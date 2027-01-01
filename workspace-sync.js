/* Shared workspace synchronization. The staff key is supplied by the caller. */
(function (root) {
  'use strict';
  const collections = ['jobs', 'parts', 'invoices', 'promos'];
  const fields = ['business', 'businessWhatsApp', 'currency'];
  const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
  }
  const equal = (a, b) => canonical(a) === canonical(b);
  const empty = () => ({ version: 1, settings: {}, jobs: [], parts: [], invoices: [], promos: [] });
  function snapshot(state) {
    const result = empty();
    for (const field of fields) if (state.settings[field] !== undefined) result.settings[field] = clone(state.settings[field]);
    for (const name of collections) result[name] = (state[name] || []).map(row => {
      const copy = clone(row);
      if (name === 'jobs') delete copy.clientViewViews;
      return copy;
    });
    return result;
  }
  function equivalent(a, b) {
    if (!a || !b) return a === b;
    const normalize = value => {
      const copy = clone(value);
      for (const name of collections) copy[name].sort((x, y) => x.id.localeCompare(y.id));
      return copy;
    };
    return equal(normalize(a), normalize(b));
  }
  function merge(base, local, remote, resolutions = {}) {
    base = base || empty(); remote = remote || empty();
    const result = empty(), conflicts = [];
    function choose(key, label, before, here, there) {
      if (equal(here, there)) return clone(here);
      if (equal(here, before)) return clone(there);
      if (equal(there, before)) return clone(here);
      const fingerprint = canonical([before === undefined ? null : before, here === undefined ? null : here, there === undefined ? null : there]);
      const answer = resolutions[key];
      if (answer && answer.fingerprint === fingerprint && ['local', 'cloud'].includes(answer.choice))
        return clone(answer.choice === 'local' ? here : there);
      conflicts.push({ key, label, fingerprint, local: clone(here), cloud: clone(there) });
      return clone(here);
    }
    for (const field of fields) {
      const value = choose('settings:' + field, 'Setting · ' + field, base.settings[field], local.settings[field], remote.settings[field]);
      if (value !== undefined) result.settings[field] = value;
    }
    for (const name of collections) {
      const maps = [base, local, remote].map(s => new Map(s[name].map(row => [row.id, row])));
      const ids = new Set([...maps[1].keys(), ...maps[2].keys(), ...maps[0].keys()]);
      for (const id of ids) {
        const here = maps[1].get(id), there = maps[2].get(id);
        const label = (here || there || maps[0].get(id))?.model || (here || there || maps[0].get(id))?.number || (here || there || maps[0].get(id))?.name || id;
        const value = choose(name + ':' + id, name + ' · ' + label, maps[0].get(id), here, there);
        if (value !== undefined) result[name].push(value);
      }
    }
    return { result, conflicts };
  }
  function create(options) {
    const baseName = 'softwaresoft.deviceDesk.workspaceBase.v1';
    const sessionName = 'softwaresoft.deviceDesk.staffSession.v1';
    const deviceNameKey = 'softwaresoft.deviceDesk.deviceTokens.v1';
    let session, deviceToken, refreshing, authEpoch=0, suspended=false, access = { state: 'checking' };
    function bindDevice(token) {
      try {
        const part=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
        const user=JSON.parse(atob(part)).sub;
        if(typeof user!=='string'||!user)throw Error('Invalid session');
        const tokens=JSON.parse(localStorage.getItem(deviceNameKey)||'{}');
        if(!/^[a-f0-9]{64}$/.test(tokens[user]||''))
          tokens[user]=[...crypto.getRandomValues(new Uint8Array(32))].map(v=>v.toString(16).padStart(2,'0')).join('');
        localStorage.setItem(deviceNameKey,JSON.stringify(tokens));deviceToken=tokens[user];
      } catch { deviceToken=''; }
    }
    // Never restore a browser session after reopening or reloading the desk.
    try { sessionStorage.removeItem(sessionName); } catch {}
    try {
      const fragment = new URLSearchParams(location.hash.slice(1));
      if (fragment.has('access_token') && fragment.has('refresh_token')) {
        session = {
          access_token: fragment.get('access_token'), refresh_token: fragment.get('refresh_token'),
          expires_at: Math.floor(Date.now() / 1000) + Number(fragment.get('expires_in') || 3600)
        };
        history.replaceState(history.state, '', location.pathname + location.search);
      }
    } catch { session = null; }
    if(session?.access_token)bindDevice(session.access_token);
    const authUrl = path => new URL('/auth/v1/' + path, options.config.endpoint);
    function saveSession(value) {
      session = value;
      if(value)suspended=false;
      try { sessionStorage.removeItem(sessionName); } catch {}
    }
    function lockOnExit() {
      authEpoch++;
      const wasSignedIn=Boolean(session?.access_token);
      suspended=true;saveSession(null);deviceToken='';
      if(wasSignedIn){setAccess({state:'signed-out'});report('setup','Staff sign-in needed')}
    }
    async function authRequest(url, body, accessToken) {
      const headers = { 'Content-Type': 'application/json', apikey: options.config.publishableKey };
      if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
      try{
        const response = await fetch(url, { method: 'POST', cache: 'no-store', headers, signal:controller.signal, body: JSON.stringify(body) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          if(data.code==='email_address_not_authorized') throw Error('Email delivery is restricted. Use your administrator password or first-time setup.');
          if(response.status===429) throw Error('Too many attempts. Please wait before trying again.');
          throw Error(data.msg || data.error_description || data.message || data.error || 'Sign-in request failed.');
        }
        return data;
      }catch(error){if(error.name==='AbortError')throw Error('Connection timed out. Try again.');throw error}
      finally{clearTimeout(timeout)}
    }
    async function accessToken() {
      if (!session?.access_token) return '';
      if (session.expires_at > Date.now() / 1000 + 60) return session.access_token;
      if(!refreshing)refreshing=(async()=>{
        const epoch=authEpoch,refreshToken=session.refresh_token;
        try {
          const data = await authRequest(authUrl('token?grant_type=refresh_token'), { refresh_token: refreshToken });
          if(epoch!==authEpoch)return '';
          saveSession({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at || Math.floor(Date.now()/1000) + data.expires_in });
          return session.access_token;
        } catch { if(epoch===authEpoch)saveSession(null); return ''; }
      })().finally(()=>{refreshing=null});
      return refreshing;
    }
    async function signIn(email) {
      const url = authUrl('otp');
      url.searchParams.set('redirect_to', 'https://bbilltinemasa-netizen.github.io/softwaresoft-device-desk/');
      await authRequest(url, { email, create_user: true });
    }
    async function setupAdministrator(setupKey,password,deviceName) {
      await authRequest(new URL('admin-setup',options.config.endpoint),{setupKey,password});
      await signInPassword('main-admin',password,true);
      try { await claimOwner(setupKey,deviceName); }
      catch(error) { await checkAccess(); throw error; }
    }
    async function getSetupStatus() {
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),10000);
      try{
        const response=await fetch(new URL('admin-setup',options.config.endpoint),{
          headers:{apikey:options.config.publishableKey},cache:'no-store',signal:controller.signal
        });
        if(!response.ok) return null;
        const data=await response.json();
        return typeof data.setupAvailable==='boolean'?data.setupAvailable:null;
      }catch{return null}finally{clearTimeout(timeout)}
    }
    async function signInPassword(username, password, skipAccessCheck=false) {
      const epoch=authEpoch;
      const email = username.includes('@') ? username.trim().toLowerCase() : username.trim().toLowerCase() + '@staff.device-desk.invalid';
      const data = await authRequest(authUrl('token?grant_type=password'), { email, password });
      if(epoch!==authEpoch)throw Error('Sign in again to continue.');
      saveSession({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at || Math.floor(Date.now()/1000) + data.expires_in });
      bindDevice(data.access_token);
      if(!skipAccessCheck) await checkAccess();
    }
    async function verifyEmailLink(value) {
      let link; try { link = new URL(value.trim()); } catch { throw Error('Paste the sign-in link from your Supabase email.'); }
      const origin = new URL(options.config.endpoint).origin;
      const token = link.searchParams.get('token_hash') || link.searchParams.get('token');
      if (link.origin !== origin || link.pathname !== '/auth/v1/verify' || !token)
        throw Error('This is not a sign-in link for this Device Desk.');
      const data = await authRequest(authUrl('verify'), { token_hash: token, type: 'email' });
      saveSession({ access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at || Math.floor(Date.now()/1000) + data.expires_in });
      bindDevice(data.access_token);
      await checkAccess();
    }
    async function signOut() {
      suspended=true;
      const token = session?.access_token;
      try { if (token) await authRequest(authUrl('logout?scope=local'), {}, token); }
      finally {
        saveSession(null);
        deviceToken = '';
        setAccess({ state: 'signed-out' }); report('setup', 'Staff sign-in needed');
      }
    }
    let status = { state: 'setup', label: 'Cloud sync setup needed' }, conflicts = [], running = false, pending = false, timer;
    function report(state, label, detail = '') {
      status = { state, label, detail };
      options.onStatus?.(status);
    }
    function database() {
      return new Promise((resolve, reject) => {
        const req = indexedDB.open('softwaresoft-device-desk-sync', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('state');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(Error('Browser database is unavailable.'));
        req.onblocked = () => reject(Error('Browser database is blocked.'));
      });
    }
    async function baseAccess(value, write = false) {
      const db = await database();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('state', write ? 'readwrite' : 'readonly');
        const req = write ? tx.objectStore('state').put(value, baseName) : tx.objectStore('state').get(baseName);
        tx.oncomplete = () => { db.close(); resolve(write ? undefined : req.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(Error('Could not store the sync checkpoint.')); };
      });
    }
    async function request(body) {
      const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 30000);
      try {
        const token = await accessToken();
        if (!token) throw Error('Sign in to the staff workspace first.');
        const response = await fetch(new URL('staff-workspace', options.config.endpoint), {
          method: 'POST', cache: 'no-store', signal: controller.signal,
          headers: { 'Content-Type': 'application/json', apikey: options.config.publishableKey, Authorization: 'Bearer ' + token },
          body: JSON.stringify({ ...body, deviceToken }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const error = Error(data.error || 'Cloud workspace request failed.');
          error.status = response.status;
          throw error;
        }
        return data;
      } finally { clearTimeout(timeout); }
    }
    function setAccess(value) {
      if (!equal(access, value)) { access = value; options.onAccess?.(access); }
    }
    async function checkAccess() {
      if (!session?.access_token || !deviceToken) { setAccess({ state: 'signed-out' }); return access; }
      const epoch=authEpoch;
      try { const result=await request({ action: 'me' });if(epoch===authEpoch)setAccess(result); }
      catch (error) { if(epoch===authEpoch)setAccess({ state: 'access-error', detail: error.message }); }
      return access;
    }
    async function staffAction(action, values = {}) {
      return request({ ...values, action });
    }
    async function updateAdminLogin(values) {
      const result=await staffAction('update-admin-login',values);
      await checkAccess();
      return result;
    }
    async function claimOwner(adminKey, deviceName) {
      await request({ action: 'claim-owner', adminKey, deviceName }); await checkAccess(); schedule();
    }
    async function recoverOwner(adminKey, deviceName) {
      await request({ action: 'recover-owner', adminKey, deviceName }); await checkAccess(); schedule();
    }
    async function setPassword(password) {
      if (password.length < 12 || password.length > 128) throw Error('Use 12–128 characters.');
      const token = await accessToken();
      if (!token) throw Error('Sign in again first.');
      const response = await fetch(authUrl('user'), {
        method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: options.config.publishableKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.msg || data.message || 'Could not set the password.');
    }
    async function requestDevice(deviceName) {
      await request({ action: 'request-device', deviceName }); await checkAccess();
    }
    function can(permission) {
      return access.state === 'approved' && (access.role === 'owner' || (access.permissions || []).includes(permission));
    }
    function canChange(before, after) {
      if (access.state !== 'approved') return false;
      const pairs = [['jobs','jobs'],['parts','inventory'],['invoices','invoices'],['promos','promotions'],['settings','business']];
      return pairs.every(([field, permission]) => {
        const a=clone(before[field]), b=clone(after[field]);
        if (Array.isArray(a)) a.sort((x,y)=>x.id.localeCompare(y.id));
        if (Array.isArray(b)) b.sort((x,y)=>x.id.localeCompare(y.id));
        return equal(a,b) || can(permission);
      });
    }
    function redactClient(value) {
      const copy=clone(value);
      if(!copy||can('client-section'))return copy;
      for(const job of copy.jobs||[])for(const field of ['clientPortalToken','clientViewEnabled','clientViewViews','clientViewLastViewedAt'])delete job[field];
      return copy;
    }
    async function perform(resolutions = {}) {
      if(suspended)return;
      if (!options.allowed()) { report('setup', 'Cloud sync setup needed'); return; }
      if (!session?.access_token) { report('setup', 'Staff sign-in needed'); return; }
      if (access.state !== 'approved') { report('setup', 'Device approval needed'); return; }
      if (options.editing()) { report('waiting', 'Sync waits until editing is finished'); return; }
      report('syncing', 'Syncing workspace…');
      try {
        const base = redactClient(await baseAccess());
        for (let attempt = 0; attempt < 4; attempt++) {
          if (suspended) return;
          if (!options.allowed() || options.editing()) { pending = true; return; }
          const cloud = await request({ action: 'read' });
          if (!Number.isSafeInteger(cloud.version) || cloud.version < 0 || (cloud.version && !cloud.snapshot))
            throw Error('The cloud returned an invalid workspace.');
          if (!options.allowed() || options.editing()) { pending = true; return; }
          const rawLocal=snapshot(options.getState()),local=redactClient(rawLocal),comparable=clone(local);
          if(!equivalent(rawLocal,local))options.apply(local);
          // A fresh browser's default business details should adopt existing cloud settings.
          if (!base && cloud.snapshot) for (const field of fields) {
            if (comparable.settings[field] === options.defaults[field]) delete comparable.settings[field];
          }
          const merged = merge(base, comparable, cloud.snapshot, resolutions);
          if (merged.conflicts.length) {
            conflicts = merged.conflicts;
            report('conflict', 'Sync needs review', 'Changes to the same record were made on different devices.');
            return;
          }
          let committed = merged.result;
          if (!cloud.snapshot || !equivalent(committed, cloud.snapshot)) {
            if (!canChange(cloud.snapshot || empty(), committed))
              throw Error('Administrator permission is required for one or more local changes. Ask the main administrator to review them.');
            try {
              await request({ action: 'write', expectedVersion: cloud.version, snapshot: committed });
            } catch (error) { if (error.status === 409) continue; throw error; }
          } else committed = cloud.snapshot;
          if (suspended || !options.allowed()) return;
          const latest = redactClient(snapshot(options.getState()));
          const after = merge(local, latest, committed);
          if (after.conflicts.length || options.editing()) {
            await baseAccess(local, true);
            pending = true;
            report('waiting', 'New changes waiting to sync');
            return;
          }
          if (!equivalent(latest, after.result)) options.apply(after.result);
          await baseAccess(committed, true);
          conflicts = [];
          report('live', 'Cloud synced', 'Last synced ' + new Date().toLocaleTimeString());
          if (!equivalent(after.result, committed)) pending = true;
          return;
        }
        throw Error('Another device is saving. Sync will retry shortly.');
      } catch (error) {
        report('error', 'Cloud sync failed', error.message || 'Check the connection and staff key.');
      }
    }
    async function sync(resolutions = {}) {
      if (running) { pending = true; return; }
      running = true;
      try {
        if (navigator.locks?.request) await navigator.locks.request('softwaresoft-device-desk-sync', () => perform(resolutions));
        else await perform(resolutions);
      } finally {
        running = false;
        if (pending) { pending = false; schedule(); }
      }
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(() => sync(), 1000); }
    async function clearSyncedCache() {
      await sync();
      const base=await baseAccess();
      if(status.state!=='live'||!base||!equivalent(snapshot(options.getState()),base))
        throw Error('Some changes have not synced. Keep the local copy until they are synced.');
      suspended=true;
      try { await baseAccess(null,true); options.clearCache?.(); }
      catch(error){suspended=false;throw error}
    }
    function start() {
      checkAccess().then(() => schedule());
      setInterval(async () => { if (!document.hidden) { await checkAccess(); sync(); } }, 15000);
      window.addEventListener('online', schedule);
      document.addEventListener('visibilitychange', () => { if (document.hidden) lockOnExit(); else schedule(); });
      window.addEventListener('pagehide',lockOnExit);
      document.addEventListener('focusout', () => { if (status.state === 'waiting') schedule(); });
    }
    return { start, schedule, sync, signIn, signInPassword, setupAdministrator, getSetupStatus, verifyEmailLink, signOut, clearSyncedCache, checkAccess, staffAction, updateAdminLogin, claimOwner, recoverOwner, setPassword, requestDevice, can, canChange,
      getAccess: () => access, isSignedIn: () => Boolean(session?.access_token), getStatus: () => status, getConflicts: () => conflicts };
  }
  const api = { snapshot, equivalent, merge, empty, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DeviceDeskWorkspace = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
