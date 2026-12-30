const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('workspace-sync.js', 'utf8');
const copy = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
let cloud = { version: 0, snapshot: null }, race = false;
function device(initial, access = { state: 'approved', role: 'owner', username: 'main-admin', permissions: [] }) {
  let local = copy(initial), checkpoint;
  const indexedDB = { open() {
    const request = {};
    queueMicrotask(() => {
      request.result = {
        close() {},
        transaction() {
          const tx = {};
          tx.objectStore = () => ({
            get() { const r = { result: copy(checkpoint) }; setImmediate(() => tx.oncomplete()); return r; },
            put(v) { checkpoint = copy(v); setImmediate(() => tx.oncomplete()); return {}; }
          });
          return tx;
        }
      };
      request.onsuccess();
    });
    return request;
  }};
  const fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    let status = 200, result;
    assert.equal(opts.headers.Authorization, 'Bearer x.eyJzdWIiOiJ0ZXN0LXVzZXIifQ.x');
    if (body.action === 'me') result = copy(access);
    else if (body.action === 'read') result = copy(cloud);
    else if (race || body.expectedVersion !== cloud.version) { race = false; status = 409; result = { error: 'changed' }; }
    else { cloud = { version: cloud.version + 1, snapshot: copy(body.snapshot) }; result = { version: cloud.version }; }
    return { ok: status === 200, status, json: async () => result };
  };
  const storage = new Map();
  const context = { module: { exports: {} }, indexedDB, fetch, URL, URLSearchParams, AbortController, setTimeout, clearTimeout, navigator: {}, atob,
    crypto: require('node:crypto').webcrypto, localStorage: { getItem: k=>storage.get(k), setItem: (k,v)=>storage.set(k,v), removeItem: k=>storage.delete(k) },
    location: { hash: '#access_token=x.eyJzdWIiOiJ0ZXN0LXVzZXIifQ.x&refresh_token=test-refresh&expires_in=9999999999', origin: 'https://example.test', pathname: '/desk/' },
    history: { state:null, replaceState() {} }, sessionStorage: { removeItem() {} } };
  vm.runInNewContext(source, context);
  const sync = context.module.exports.create({
    config: { endpoint: 'https://example.test/functions/v1/client-portal', publishableKey: 'test' },
    key: () => 'test', allowed: () => true, editing: () => false,
    defaults: { business: 'softwaresoft', businessWhatsApp: '', currency: 'XAF' },
    getState: () => local, apply: value => { local = copy(value); }
  });
  return { sync, get: () => local };
}
const initial = jobs => ({ version: 1, settings: { business: 'Shop', businessWhatsApp: '', currency: 'XAF' }, jobs, parts: [], invoices: [], promos: [] });
(async () => {
  const first = device(initial([{ id: 'a', model: 'A', status: 'Received' }]));
  const second = device(initial([{ id: 'b', model: 'B', status: 'Received' }]));
  await first.sync.checkAccess();
  await second.sync.checkAccess();
  await first.sync.sync();
  assert.equal(first.sync.getStatus().state, 'live');
  race = true;
  await second.sync.sync();
  assert.equal(second.sync.getStatus().state, 'live');
  assert.equal(second.get().jobs.length, 2);
  await first.sync.sync();
  assert.equal(first.get().jobs.length, 2);
  first.get().jobs.find(j => j.id === 'a').status = 'In repair';
  second.get().jobs.find(j => j.id === 'a').status = 'Pending';
  await first.sync.sync();
  await second.sync.sync();
  assert.equal(second.sync.getStatus().state, 'conflict');
  const conflict = second.sync.getConflicts()[0];
  await second.sync.sync({ [conflict.key]: { choice: 'local', fingerprint: conflict.fingerprint } });
  assert.equal(second.sync.getStatus().state, 'live');
  assert.equal(cloud.snapshot.jobs.find(j => j.id === 'a').status, 'Pending');
  const pending = device(initial([]), { state: 'pending', role: 'staff', permissions: [] });
  await pending.sync.checkAccess(); await pending.sync.sync();
  assert.equal(pending.sync.getStatus().state, 'setup');
  const limited = device(copy(cloud.snapshot), { state: 'approved', role: 'staff', permissions: ['jobs'] });
  await limited.sync.checkAccess(); await limited.sync.sync();
  assert.equal(limited.sync.getStatus().state, 'live');
  limited.get().settings.business = 'Unauthorized change';
  await limited.sync.sync();
  assert.equal(limited.sync.getStatus().state, 'error');
  assert.notEqual(cloud.snapshot.settings.business, 'Unauthorized change');
  console.log('PASS: two-device sync, version retry, conflict review and resolution');
})().catch(error => { console.error(error); process.exitCode = 1; });
