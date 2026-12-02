// Persistência das contas. Segredos (Secret Access Key / Session Token) são
// criptografados com o safeStorage do Electron (DPAPI no Windows, Keychain no
// macOS, libsecret no Linux) e nunca são enviados ao processo de renderização.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { t } = require('./i18n');

let cache = null;

const filePath = () => path.join(app.getPath('userData'), 'accounts.json');

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(filePath(), 'utf8')).accounts || [];
  } catch {
    cache = [];
  }
  return cache;
}

function persist() {
  const p = filePath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, accounts: cache }, null, 2));
  fs.renameSync(tmp, p);
}

async function seal(value) {
  if (!value) return null;
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    const buf = await safeStorage.encryptStringAsync(value);
    return { enc: 'safeStorage', data: buf.toString('base64') };
  }
  return { enc: 'none', data: Buffer.from(value, 'utf8').toString('base64') };
}

// Retorna { value, reseal } — reseal indica que a chave foi rotacionada.
async function unseal(sealed) {
  if (!sealed) return { value: '', reseal: false };
  const buf = Buffer.from(sealed.data, 'base64');
  if (sealed.enc !== 'safeStorage') return { value: buf.toString('utf8'), reseal: false };
  const r = await safeStorage.decryptStringAsync(buf);
  return { value: r.result, reseal: !!r.shouldReEncrypt };
}

function toPublic(a) {
  return {
    id: a.id,
    name: a.name,
    accessKeyId: a.accessKeyId,
    region: a.region,
    endpoint: a.endpoint || '',
    forcePathStyle: !!a.forcePathStyle,
    hasSecret: !!a.secret,
    hasSessionToken: !!a.sessionToken,
    externalBuckets: a.externalBuckets || [],
    createdAt: a.createdAt,
  };
}

function normalizeFields(data) {
  const name = String(data.name || '').trim();
  const accessKeyId = String(data.accessKeyId || '').trim();
  const region = String(data.region || '').trim() || 'us-east-1';
  let endpoint = String(data.endpoint || '').trim().replace(/\/+$/, '');
  if (!name) throw new Error(t('Informe um nome para a conta.'));
  if (!accessKeyId) throw new Error(t('Informe o Access Key ID.'));
  if (endpoint) {
    if (!/^https?:\/\//i.test(endpoint)) endpoint = `https://${endpoint}`;
    try {
      new URL(endpoint);
    } catch {
      throw new Error(t('Endpoint inválido.'));
    }
  }
  return { name, accessKeyId, region, endpoint, forcePathStyle: !!data.forcePathStyle };
}

function find(id) {
  const a = load().find((x) => x.id === id);
  if (!a) throw new Error(t('Conta não encontrada.'));
  return a;
}

function listPublic() {
  return load().map(toPublic);
}

async function save(data) {
  const list = load();
  const fields = normalizeFields(data);
  const secret = String(data.secretAccessKey || '').trim();
  const token = String(data.sessionToken || '').trim();
  let acc;
  if (data.id) {
    acc = find(data.id);
    Object.assign(acc, fields);
    if (secret) acc.secret = await seal(secret);
    if (token) acc.sessionToken = await seal(token);
    else if (data.clearSessionToken) delete acc.sessionToken;
  } else {
    if (!secret) throw new Error(t('Informe a Secret Access Key.'));
    acc = {
      id: crypto.randomUUID(),
      ...fields,
      secret: await seal(secret),
      sessionToken: token ? await seal(token) : undefined,
      externalBuckets: [],
      createdAt: new Date().toISOString(),
    };
    list.push(acc);
  }
  persist();
  return acc;
}

function remove(id) {
  cache = load().filter((a) => a.id !== id);
  persist();
}

async function getFull(id) {
  const a = find(id);
  const secret = await unseal(a.secret);
  const token = await unseal(a.sessionToken);
  if (secret.reseal || token.reseal) {
    if (secret.reseal) a.secret = await seal(secret.value);
    if (token.reseal) a.sessionToken = await seal(token.value);
    persist();
  }
  return {
    ...toPublic(a),
    secretAccessKey: secret.value,
    sessionToken: token.value || undefined,
  };
}

// Monta credenciais a partir do formulário (para "Testar conexão") sem salvar.
// Em edição, campos secretos vazios reaproveitam os valores salvos.
async function resolveDraft(data) {
  const base = data.id ? await getFull(data.id) : {};
  const fields = normalizeFields(data);
  const secretAccessKey = String(data.secretAccessKey || '').trim() || base.secretAccessKey;
  if (!secretAccessKey) throw new Error(t('Informe a Secret Access Key.'));
  const token = String(data.sessionToken || '').trim();
  return {
    ...fields,
    id: data.id || 'draft',
    secretAccessKey,
    sessionToken: token || (data.clearSessionToken ? undefined : base.sessionToken),
    externalBuckets: base.externalBuckets || [],
  };
}

// Aceita "bucket", "s3://bucket/prefixo/" ou "arn:aws:s3:::bucket".
function parseBucketInput(raw) {
  let s = String(raw || '').trim();
  s = s.replace(/^arn:aws:s3:::/i, '').replace(/^s3:\/\//i, '');
  const idx = s.indexOf('/');
  if (idx === -1) return { name: s, prefix: '' };
  return { name: s.slice(0, idx), prefix: s.slice(idx + 1) };
}

function addExternal(id, input) {
  const acc = find(id);
  const parsed = parseBucketInput(input.name);
  const name = parsed.name;
  let prefix = String(input.prefix || parsed.prefix || '').trim().replace(/^\/+/, '');
  if (prefix && !prefix.endsWith('/')) prefix += '/';
  if (!name) throw new Error(t('Informe o nome do bucket.'));
  acc.externalBuckets = acc.externalBuckets || [];
  const entry = {
    name,
    region: String(input.region || '').trim(),
    prefix,
    label: String(input.label || '').trim(),
  };
  const existing = acc.externalBuckets.findIndex((b) => b.name === name);
  if (existing >= 0) acc.externalBuckets[existing] = entry;
  else acc.externalBuckets.push(entry);
  persist();
  return acc;
}

function removeExternal(id, name) {
  const acc = find(id);
  acc.externalBuckets = (acc.externalBuckets || []).filter((b) => b.name !== name);
  persist();
  return acc;
}

module.exports = {
  listPublic,
  toPublic,
  save,
  remove,
  getFull,
  resolveDraft,
  addExternal,
  removeExternal,
};
