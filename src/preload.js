const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function call(channel, ...args) {
  const r = await ipcRenderer.invoke(channel, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

contextBridge.exposeInMainWorld('api', {
  accounts: {
    list: () => call('accounts:list'),
    save: (data) => call('accounts:save', data),
    remove: (id) => call('accounts:delete', id),
    test: (data) => call('accounts:test', data),
  },
  external: {
    add: (id, bucket) => call('external:add', id, bucket),
    remove: (id, name) => call('external:remove', id, name),
  },
  s3: {
    listBuckets: (id) => call('s3:listBuckets', id),
    createBucket: (id, name, region) => call('s3:createBucket', id, name, region),
    deleteBucket: (id, name) => call('s3:deleteBucket', id, name),
    listObjects: (id, bucket, prefix, token) => call('s3:listObjects', id, bucket, prefix, token),
    createFolder: (id, bucket, prefix, name) => call('s3:createFolder', id, bucket, prefix, name),
    remove: (id, bucket, items) => call('s3:delete', id, bucket, items),
    rename: (id, bucket, key, newKey) => call('s3:rename', id, bucket, key, newKey),
    head: (id, bucket, key) => call('s3:head', id, bucket, key),
    acl: (id, bucket, key) => call('s3:acl', id, bucket, key),
    tags: (id, bucket, key) => call('s3:tags', id, bucket, key),
    versions: (id, bucket, key) => call('s3:versions', id, bucket, key),
    preview: (id, bucket, key) => call('s3:preview', id, bucket, key),
    presign: (id, bucket, key, expires) => call('s3:presign', id, bucket, key, expires),
    upload: (id, bucket, prefix, paths) => call('s3:upload', id, bucket, prefix, paths),
    download: (id, bucket, items, basePrefix) => call('s3:download', id, bucket, items, basePrefix),
  },
  settings: ipcRenderer.sendSync('settings:getSync'),
  setTheme: (theme) => call('settings:setTheme', theme),
  setLanguage: (language) => call('settings:setLanguage', language),
  window: {
    command: (cmd) => call('window:command', cmd),
    setTitleBarColors: (colors) => call('window:titleBarColors', colors),
  },
  appInfo: () => call('app:info'),
  update: {
    status: () => call('update:status'),
    check: () => call('update:check'),
    download: () => call('update:download'),
    install: () => call('update:install'),
    setAuto: (enabled) => call('update:setAuto', enabled),
    onStatus: (cb) => {
      const h = (_e, s) => cb(s);
      ipcRenderer.on('update:status', h);
      return () => ipcRenderer.removeListener('update:status', h);
    },
  },
  openDataFolder: () => call('shell:openDataFolder'),
  openLink: (key) => call('shell:openLink', key),
  pickUpload: (folders) => call('dialog:pickUpload', folders),
  copy: (text) => call('clipboard:write', text),
  showItem: (p) => call('shell:showItem', p),
  cancelTransfer: (id) => call('transfer:cancel', id),
  stopTransfer: (id) => call('transfer:stop', id),
  startTransfer: (id) => call('transfer:start', id),
  removeTransfer: (id) => call('transfer:remove', id),
  onTransfer: (cb) => {
    const h = (_e, payload) => cb(payload);
    ipcRenderer.on('transfer:update', h);
    return () => ipcRenderer.removeListener('transfer:update', h);
  },
  pathForFile: (file) => webUtils.getPathForFile(file),
});
