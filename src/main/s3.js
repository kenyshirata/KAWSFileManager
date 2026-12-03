// Operações S3 executadas no processo principal.
const { t } = require('./i18n');
const {
  S3Client,
  ListBucketsCommand,
  ListObjectsV2Command,
  GetBucketLocationCommand,
  PutObjectCommand,
  DeleteObjectsCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand,
  GetObjectCommand,
  CreateBucketCommand,
  DeleteBucketCommand,
  GetObjectAclCommand,
  GetObjectTaggingCommand,
  ListObjectVersionsCommand,
} = require('@aws-sdk/client-s3');
const { Upload } = require('@aws-sdk/lib-storage');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const { Transform } = require('stream');
const store = require('./store');

let emit = () => {};
const clients = new Map(); // `${accountId}|${region}` -> S3Client
const regions = new Map(); // `${accountId}|${bucket}` -> region
const transfers = new Map();

const CONCURRENCY = 3;

function setEmitter(fn) {
  emit = fn;
}

function invalidate(accountId) {
  for (const map of [clients, regions]) {
    for (const key of [...map.keys()]) {
      if (key.startsWith(`${accountId}|`)) {
        const v = map.get(key);
        if (v && typeof v.destroy === 'function') v.destroy();
        map.delete(key);
      }
    }
  }
}

function buildClient(acc, region) {
  const config = {
    region: region || acc.region || 'us-east-1',
    followRegionRedirects: true,
    credentials: {
      accessKeyId: acc.accessKeyId,
      secretAccessKey: acc.secretAccessKey,
      sessionToken: acc.sessionToken || undefined,
    },
  };
  if (acc.endpoint) {
    config.endpoint = acc.endpoint;
    config.forcePathStyle = !!acc.forcePathStyle;
    // Provedores compatíveis (MinIO, R2, Wasabi...) nem sempre aceitam os
    // checksums padrão das versões recentes do SDK.
    config.requestChecksumCalculation = 'WHEN_REQUIRED';
    config.responseChecksumValidation = 'WHEN_REQUIRED';
  } else if (acc.forcePathStyle) {
    config.forcePathStyle = true;
  }
  return new S3Client(config);
}

async function client(accountId, region) {
  const acc = await store.getFull(accountId);
  const r = region || acc.region || 'us-east-1';
  const key = `${accountId}|${r}`;
  if (!clients.has(key)) clients.set(key, buildClient(acc, r));
  return clients.get(key);
}

function normalizeLocation(lc) {
  if (!lc) return 'us-east-1';
  if (lc === 'EU') return 'eu-west-1';
  return lc;
}

async function bucketClient(accountId, bucket) {
  const key = `${accountId}|${bucket}`;
  if (!regions.has(key)) {
    const acc = await store.getFull(accountId);
    const ext = (acc.externalBuckets || []).find((b) => b.name === bucket);
    let region = ext && ext.region ? ext.region : null;
    if (!region && !acc.endpoint) {
      try {
        const r = await (await client(accountId)).send(new GetBucketLocationCommand({ Bucket: bucket }));
        region = normalizeLocation(r.LocationConstraint);
      } catch {
        // Sem permissão GetBucketLocation: followRegionRedirects resolve.
      }
    }
    regions.set(key, region || acc.region || 'us-east-1');
  }
  return client(accountId, regions.get(key));
}

const ERROR_MESSAGES = {
  InvalidAccessKeyId: 'Access Key ID inválido ou inexistente.',
  SignatureDoesNotMatch: 'Secret Access Key inválida (assinatura não confere).',
  AccessDenied: 'Acesso negado — verifique as permissões IAM / bucket policy.',
  Forbidden: 'Acesso negado — verifique as permissões IAM / bucket policy.',
  NoSuchBucket: 'Bucket não encontrado.',
  NoSuchKey: 'Objeto não encontrado.',
  NotFound: 'Não encontrado.',
  BucketAlreadyExists: 'Já existe um bucket com esse nome (os nomes são globais).',
  BucketAlreadyOwnedByYou: 'Você já possui um bucket com esse nome.',
  BucketNotEmpty: 'O bucket não está vazio. Remova todos os objetos antes de excluí-lo.',
  ExpiredToken: 'O Session Token expirou.',
  InvalidToken: 'Session Token inválido.',
  InvalidBucketName: 'Nome de bucket inválido.',
  PermanentRedirect: 'O bucket está em outra região. Informe a região correta.',
  IllegalLocationConstraintException: 'Região incompatível com o endpoint.',
  RequestTimeTooSkewed: 'O relógio do computador está muito diferente do horário do servidor.',
  AbortError: 'Operação cancelada.',
  InvalidObjectState: 'Objeto arquivado (Glacier) — restaure-o antes de baixar.',
};

function friendlyError(err) {
  if (!err) return t('Erro desconhecido.');
  const code = err.name || err.Code || err.code;
  if (ERROR_MESSAGES[code]) return `${t(ERROR_MESSAGES[code])} (${code})`;
  if (['ENOTFOUND', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN'].includes(err.code)) {
    return t('Não foi possível conectar ao endpoint ({code}).', { code: err.code });
  }
  const status = err.$metadata && err.$metadata.httpStatusCode;
  if (status === 403) return `${t(ERROR_MESSAGES.AccessDenied)} (403)`;
  if (status === 404) return t('Não encontrado (404).');
  return err.message || String(err);
}

async function testConnection(acc) {
  const c = buildClient(acc, acc.region);
  try {
    const r = await c.send(new ListBucketsCommand({}));
    const n = (r.Buckets || []).length;
    return { ok: true, message: t('Conexão OK — {n} bucket(s) visível(is).', { n }) };
  } catch (err) {
    if (err.name === 'AccessDenied' || (err.$metadata && err.$metadata.httpStatusCode === 403 && err.name !== 'InvalidAccessKeyId' && err.name !== 'SignatureDoesNotMatch')) {
      return {
        ok: true,
        message: t('Credenciais válidas, mas sem permissão s3:ListAllMyBuckets. Use "External buckets" para acessar buckets específicos.'),
      };
    }
    throw err;
  } finally {
    c.destroy();
  }
}

async function listBuckets(accountId) {
  const acc = await store.getFull(accountId);
  let owned = [];
  let ownedError = null;
  try {
    const r = await (await client(accountId)).send(new ListBucketsCommand({}));
    owned = (r.Buckets || []).map((b) => ({
      name: b.Name,
      creationDate: b.CreationDate ? b.CreationDate.toISOString() : null,
      region: b.BucketRegion || null,
    }));
    for (const b of owned) if (b.region) regions.set(`${accountId}|${b.name}`, b.region);
  } catch (err) {
    ownedError = friendlyError(err);
  }
  owned.sort((a, b) => a.name.localeCompare(b.name));
  return { owned, external: acc.externalBuckets || [], ownedError };
}

async function createBucket(accountId, name, region) {
  const acc = await store.getFull(accountId);
  const r = region || acc.region || 'us-east-1';
  const input = { Bucket: name };
  if (!acc.endpoint && r !== 'us-east-1') input.CreateBucketConfiguration = { LocationConstraint: r };
  await (await client(accountId, r)).send(new CreateBucketCommand(input));
  regions.set(`${accountId}|${name}`, r);
  return { name, region: r };
}

async function deleteBucket(accountId, name) {
  const c = await bucketClient(accountId, name);
  await c.send(new DeleteBucketCommand({ Bucket: name }));
  regions.delete(`${accountId}|${name}`);
}

async function listObjects(accountId, bucket, prefix = '', token = null) {
  const c = await bucketClient(accountId, bucket);
  const r = await c.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix || undefined,
      Delimiter: '/',
      ContinuationToken: token || undefined,
      MaxKeys: 1000,
    })
  );
  const folders = (r.CommonPrefixes || []).map((p) => ({
    prefix: p.Prefix,
    name: p.Prefix.slice(prefix.length).replace(/\/$/, ''),
  }));
  const files = (r.Contents || [])
    .filter((o) => o.Key !== prefix)
    .map((o) => ({
      key: o.Key,
      name: o.Key.slice(prefix.length),
      size: o.Size || 0,
      lastModified: o.LastModified ? o.LastModified.toISOString() : null,
      storageClass: o.StorageClass || 'STANDARD',
      etag: o.ETag || '',
    }));
  return { folders, files, nextToken: r.IsTruncated ? r.NextContinuationToken : null };
}

async function listAllKeys(c, bucket, prefix) {
  const keys = [];
  let token;
  do {
    const r = await c.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token })
    );
    for (const o of r.Contents || []) keys.push(o.Key);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

async function deleteItems(accountId, bucket, items) {
  const c = await bucketClient(accountId, bucket);
  const set = new Set();
  for (const item of items) {
    if (item.isFolder) for (const k of await listAllKeys(c, bucket, item.key)) set.add(k);
    else set.add(item.key);
  }
  const keys = [...set];
  const errors = [];
  for (let i = 0; i < keys.length; i += 1000) {
    const batch = keys.slice(i, i + 1000);
    const r = await c.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
      })
    );
    for (const e of r.Errors || []) errors.push(`${e.Key}: ${e.Message || e.Code}`);
  }
  return { deleted: keys.length - errors.length, errors };
}

async function createFolder(accountId, bucket, prefix, name) {
  const clean = String(name || '').trim().replace(/^\/+|\/+$/g, '');
  if (!clean) throw new Error(t('Informe o nome da pasta.'));
  const c = await bucketClient(accountId, bucket);
  const key = `${prefix}${clean}/`;
  await c.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: '' }));
  return key;
}

function encodeCopySource(bucket, key) {
  return `${bucket}/${encodeURIComponent(key).replace(/%2F/g, '/')}`;
}

async function objectExists(c, bucket, key) {
  try {
    await c.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (err) {
    if (err.name === 'NotFound' || err.name === 'NoSuchKey' || (err.$metadata && err.$metadata.httpStatusCode === 404)) return false;
    throw err;
  }
}

// Renomear = copiar + excluir o original. Nunca sobrescreve outro objeto.
async function renameObject(accountId, bucket, key, newKey) {
  newKey = String(newKey || '');
  if (!newKey || newKey === key) return;
  if (newKey.endsWith('/') || newKey.split('/').some((s) => !s)) throw new Error(t('Nome inválido: não pode terminar com "/" nem ter "//".'));
  const c = await bucketClient(accountId, bucket);
  if (await objectExists(c, bucket, newKey)) throw new Error(t('Já existe um objeto com o nome "{name}". Escolha outro nome.', { name: newKey }));
  await c.send(
    new CopyObjectCommand({
      Bucket: bucket,
      Key: newKey,
      CopySource: encodeCopySource(bucket, key),
      MetadataDirective: 'COPY',
    })
  );
  await c.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}

async function headObject(accountId, bucket, key) {
  const c = await bucketClient(accountId, bucket);
  const r = await c.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  return {
    key,
    bucket,
    region: regions.get(`${accountId}|${bucket}`) || null,
    size: r.ContentLength,
    contentType: r.ContentType,
    lastModified: r.LastModified ? r.LastModified.toISOString() : null,
    etag: r.ETag,
    storageClass: r.StorageClass || 'STANDARD',
    versionId: r.VersionId,
    serverSideEncryption: r.ServerSideEncryption,
    cacheControl: r.CacheControl,
    contentEncoding: r.ContentEncoding,
    contentDisposition: r.ContentDisposition,
    contentLanguage: r.ContentLanguage,
    expires: r.ExpiresString || (r.Expires ? new Date(r.Expires).toUTCString() : undefined),
    websiteRedirectLocation: r.WebsiteRedirectLocation,
    sseKmsKeyId: r.SSEKMSKeyId,
    metadata: r.Metadata || {},
  };
}

// ---------------------------------------------------------------- detalhes do objeto

async function getAcl(accountId, bucket, key) {
  const c = await bucketClient(accountId, bucket);
  const r = await c.send(new GetObjectAclCommand({ Bucket: bucket, Key: key }));
  return {
    owner: (r.Owner && (r.Owner.DisplayName || r.Owner.ID)) || '',
    grants: (r.Grants || []).map((g) => {
      const ge = g.Grantee || {};
      return {
        type: ge.Type || '',
        grantee: ge.DisplayName || ge.EmailAddress || ge.ID || '',
        uri: ge.URI || '',
        permission: g.Permission || '',
      };
    }),
  };
}

async function getTags(accountId, bucket, key) {
  const c = await bucketClient(accountId, bucket);
  const r = await c.send(new GetObjectTaggingCommand({ Bucket: bucket, Key: key }));
  return (r.TagSet || []).map((x) => ({ key: x.Key, value: x.Value }));
}

async function listVersions(accountId, bucket, key) {
  const c = await bucketClient(accountId, bucket);
  const r = await c.send(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key, MaxKeys: 300 }));
  const iso = (d) => (d ? new Date(d).toISOString() : null);
  const list = [
    ...(r.Versions || []).filter((v) => v.Key === key).map((v) => ({
      versionId: v.VersionId, isLatest: !!v.IsLatest, lastModified: iso(v.LastModified),
      size: v.Size || 0, storageClass: v.StorageClass || 'STANDARD', deleteMarker: false,
    })),
    ...(r.DeleteMarkers || []).filter((v) => v.Key === key).map((v) => ({
      versionId: v.VersionId, isLatest: !!v.IsLatest, lastModified: iso(v.LastModified),
      size: null, storageClass: '', deleteMarker: true,
    })),
  ];
  list.sort((a, b) => String(b.lastModified).localeCompare(String(a.lastModified)));
  return list;
}

const PREVIEW_IMAGE_MAX = 8 * 1024 * 1024;
const PREVIEW_TEXT_MAX = 64 * 1024;
const TEXT_EXT = /\.(txt|log|md|csv|tsv|json|jsonl|ndjson|xml|ya?ml|ini|conf|cfg|toml|env|properties|html?|css|scss|less|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|kt|cs|c|h|cpp|hpp|sh|ps1|bat|sql|tf|gitignore|dockerfile)$/i;
const IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp|svg\+xml|bmp|x-icon|vnd\.microsoft\.icon|avif)$/i;

// Pré-visualização: imagens pequenas viram data: URL; texto, os primeiros 64 KB.
async function preview(accountId, bucket, key) {
  const c = await bucketClient(accountId, bucket);
  const h = await c.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  const size = h.ContentLength || 0;
  const type = (h.ContentType && h.ContentType !== 'application/octet-stream' && h.ContentType !== 'binary/octet-stream')
    ? h.ContentType.split(';')[0].trim()
    : mimeFor(key);
  const isImage = IMAGE_TYPES.test(type);
  const isText = !isImage && (/^text\//i.test(type) || /json|xml|javascript|yaml|csv/i.test(type) || TEXT_EXT.test(key));
  if (!isImage && !isText) return { kind: 'none', contentType: type, size };
  if (isImage && size > PREVIEW_IMAGE_MAX) return { kind: 'too-big', contentType: type, size };
  const input = { Bucket: bucket, Key: key };
  if (isText && size > PREVIEW_TEXT_MAX) input.Range = `bytes=0-${PREVIEW_TEXT_MAX - 1}`;
  const r = await c.send(new GetObjectCommand(input));
  const bytes = Buffer.from(await r.Body.transformToByteArray());
  if (isImage) return { kind: 'image', contentType: type, size, dataUrl: `data:${type};base64,${bytes.toString('base64')}` };
  return { kind: 'text', contentType: type, size, text: bytes.toString('utf8'), truncated: size > bytes.length };
}

async function presign(accountId, bucket, key, expiresIn = 3600) {
  const c = await bucketClient(accountId, bucket);
  const secs = Math.max(1, Math.min(604800, Number(expiresIn) || 3600));
  return getSignedUrl(c, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: secs });
}

// ---------------------------------------------------------------- transferências

function publish(t, force = true) {
  const now = Date.now();
  if (!force && now - (t.lastEmit || 0) < 150) return;
  t.lastEmit = now;
  emit('transfer:update', {
    id: t.id,
    type: t.type,
    name: t.name,
    bucket: t.bucket,
    key: t.key,
    loaded: t.loaded,
    total: t.total,
    status: t.status,
    error: t.error || null,
    file: t.type === 'download' ? t.file : undefined,
  });
}

function newTransfer(info) {
  const t = { id: crypto.randomUUID(), loaded: 0, total: 0, status: 'queued', canceled: false, stopped: false, ...info };
  transfers.set(t.id, t);
  publish(t);
  return t;
}

// Fila única para todas as transferências (no máximo CONCURRENCY ao mesmo
// tempo). Cada transferência guarda em t.run o próprio trabalho, o que permite
// parar e iniciar de novo (recomeça do zero). A promessa de schedule() só se
// resolve num estado final (concluída, erro, cancelada ou removida): uma
// transferência parada ainda pode ser retomada, então o resumo espera por ela.
const waiting = [];
let active = 0;
const FINAL = ['done', 'error', 'canceled'];

function schedule(t) {
  return new Promise((resolve) => {
    t.settle = resolve;
    waiting.push(t);
    pump();
  });
}

function finish(t) {
  const resolve = t.settle;
  t.settle = null;
  if (resolve) resolve();
}

function pump() {
  while (active < CONCURRENCY && waiting.length) {
    const t = waiting.shift();
    if (t.status !== 'queued') {
      if (FINAL.includes(t.status)) finish(t);
      continue;
    }
    active++;
    t.status = 'running';
    t.loaded = 0;
    publish(t);
    t.run()
      .catch(() => {})
      .finally(() => {
        t.abort = null;
        active--;
        publish(t);
        if (t.status !== 'stopped') finish(t);
        pump();
      });
  }
}

// Status final de uma transferência que falhou ou foi interrompida.
function settleError(t, err) {
  if (t.stopped) t.status = 'stopped';
  else if (t.canceled) t.status = 'canceled';
  else {
    t.status = 'error';
    t.error = friendlyError(err);
  }
}

function cancelTransfer(id) {
  const t = transfers.get(id);
  if (!t || ['done', 'canceled'].includes(t.status)) return;
  t.canceled = true;
  t.stopped = false;
  if (t.abort) t.abort();
  if (t.status !== 'running') {
    t.status = 'canceled';
    publish(t);
    finish(t);
  }
}

function stopTransfer(id) {
  const t = transfers.get(id);
  if (!t || !['queued', 'running'].includes(t.status)) return;
  t.stopped = true;
  if (t.abort) t.abort();
  if (t.status === 'queued') {
    t.status = 'stopped';
    publish(t);
  }
}

function startTransfer(id) {
  const t = transfers.get(id);
  if (!t || !['stopped', 'error', 'canceled'].includes(t.status)) return;
  Object.assign(t, { status: 'queued', canceled: false, stopped: false, error: null, loaded: 0 });
  publish(t);
  if (t.settle) {
    // ainda faz parte de um upload/download em andamento (pode já estar na fila)
    if (!waiting.includes(t)) waiting.push(t);
    pump();
  } else {
    schedule(t); // retomada de uma que já tinha terminado (erro/cancelada)
  }
}

function removeTransfer(id) {
  const t = transfers.get(id);
  if (t && !['queued', 'running'].includes(t.status)) {
    transfers.delete(id);
    finish(t);
  }
}

const summarize = (list) => ({
  ok: list.filter((t) => t.status === 'done').length,
  failed: list.filter((t) => t.status === 'error').length,
  total: list.length,
});

async function* walk(dir) {
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

const MIME = {
  '.txt': 'text/plain', '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css',
  '.js': 'application/javascript', '.mjs': 'application/javascript', '.json': 'application/json',
  '.xml': 'application/xml', '.csv': 'text/csv', '.md': 'text/markdown', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.zip': 'application/zip', '.gz': 'application/gzip',
  '.tar': 'application/x-tar', '.7z': 'application/x-7z-compressed', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.wasm': 'application/wasm',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const mimeFor = (key) => MIME[path.extname(key).toLowerCase()] || 'application/octet-stream';

async function upload(accountId, bucket, prefix, paths) {
  const c = await bucketClient(accountId, bucket);
  const jobs = [];
  for (const p of paths) {
    const st = await fsp.stat(p);
    if (st.isDirectory()) {
      const base = path.basename(p);
      for await (const f of walk(p)) {
        const rel = path.relative(p, f).split(path.sep).join('/');
        jobs.push({ file: f, key: `${prefix}${base}/${rel}` });
      }
    } else {
      jobs.push({ file: p, key: `${prefix}${path.basename(p)}` });
    }
  }

  const list = [];
  for (const j of jobs) {
    const st = await fsp.stat(j.file);
    const t = newTransfer({ type: 'upload', name: j.key.slice(prefix.length), bucket, key: j.key, file: j.file, total: st.size });
    t.run = () => runUpload(c, bucket, t);
    list.push(t);
  }
  await Promise.all(list.map(schedule));
  return summarize(list);
}

async function runUpload(c, bucket, t) {
  try {
    if (t.total === 0) {
      await c.send(new PutObjectCommand({ Bucket: bucket, Key: t.key, Body: '', ContentType: mimeFor(t.key) }));
    } else {
      const up = new Upload({
        client: c,
        params: { Bucket: bucket, Key: t.key, Body: fs.createReadStream(t.file), ContentType: mimeFor(t.key) },
        queueSize: 4,
        partSize: 8 * 1024 * 1024,
        leavePartsOnError: false,
      });
      t.abort = () => up.abort();
      up.on('httpUploadProgress', (p) => {
        t.loaded = p.loaded || 0;
        publish(t, false);
      });
      await up.done();
    }
    t.loaded = t.total;
    t.status = 'done';
  } catch (err) {
    settleError(t, err);
  }
}

// Caracteres proibidos em nomes do Windows (inclui as duas barras: a chave já
// foi quebrada em "/", então qualquer barra que sobrar é parte do nome).
const INVALID_WIN_CHARS = /[<>:"|?*\\/\u0000-\u001f]/g;
const RESERVED_WIN_NAMES = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;

// Um trecho da chave vira um nome de arquivo/pasta aceito pelo Windows:
// sem caracteres proibidos, sem pontos/espaços no fim (o Windows os remove e
// "..  " viraria ".."), sem nomes de dispositivo (CON, NUL...) e não vazio.
function safeSegment(s) {
  let name = s.replace(INVALID_WIN_CHARS, '_').replace(/[. ]+$/, '');
  if (!name || /^\.+$/.test(name)) return null;
  if (RESERVED_WIN_NAMES.test(name)) name = `_${name}`;
  return name;
}

// Caminho local para uma chave, sempre dentro de `dir` (também quando `dir` é
// a raiz de uma unidade, como E:\).
function safeJoin(dir, rel) {
  const parts = String(rel).split('/').map(safeSegment).filter(Boolean);
  if (!parts.length) parts.push('_');
  const root = path.resolve(dir);
  const target = path.resolve(root, ...parts);
  const inside = path.relative(root, target);
  if (!inside || inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) throw new Error(t('Caminho inválido.'));
  return target;
}

// Caminhos locais criados por downloads: os únicos que "Mostrar na pasta" abre.
const revealable = new Set();
const canReveal = (p) => typeof p === 'string' && revealable.has(path.resolve(p));

async function download(accountId, bucket, items, basePrefix, dest) {
  const c = await bucketClient(accountId, bucket);
  const jobs = [];
  if (dest.file) {
    jobs.push({ key: items[0].key, file: dest.file });
  } else {
    for (const item of items) {
      if (item.isFolder) {
        for (const k of await listAllKeys(c, bucket, item.key)) {
          if (k.endsWith('/')) continue; // marcador de pasta
          jobs.push({ key: k, file: safeJoin(dest.dir, k.slice(basePrefix.length)) });
        }
      } else {
        jobs.push({ key: item.key, file: safeJoin(dest.dir, item.key.slice(basePrefix.length)) });
      }
    }
  }

  revealable.add(path.resolve(dest.file || dest.dir));
  const list = jobs.map((j) => {
    revealable.add(path.resolve(j.file));
    const t = newTransfer({ type: 'download', name: j.key.slice(basePrefix.length) || j.key, bucket, key: j.key, file: j.file });
    t.run = () => runDownload(c, bucket, t);
    return t;
  });
  await Promise.all(list.map(schedule));
  return { ...summarize(list), destination: dest.file || dest.dir };
}

async function runDownload(c, bucket, t) {
  const ac = new AbortController();
  t.abort = () => ac.abort();
  try {
    const r = await c.send(new GetObjectCommand({ Bucket: bucket, Key: t.key }), { abortSignal: ac.signal });
    t.total = r.ContentLength || 0;
    await fsp.mkdir(path.dirname(t.file), { recursive: true });
    const counter = new Transform({
      transform(chunk, _enc, cb) {
        t.loaded += chunk.length;
        publish(t, false);
        cb(null, chunk);
      },
    });
    await pipeline(r.Body, counter, fs.createWriteStream(t.file), { signal: ac.signal });
    t.status = 'done';
  } catch (err) {
    await fsp.unlink(t.file).catch(() => {});
    settleError(t, err);
  }
}

module.exports = {
  setEmitter,
  invalidate,
  friendlyError,
  testConnection,
  listBuckets,
  createBucket,
  deleteBucket,
  listObjects,
  deleteItems,
  createFolder,
  renameObject,
  headObject,
  getAcl,
  getTags,
  listVersions,
  preview,
  presign,
  upload,
  download,
  canReveal,
  safeJoin,
  cancelTransfer,
  stopTransfer,
  startTransfer,
  removeTransfer,
};
