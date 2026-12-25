// Storage layer.
// 1) IndexedDB in the browser: always on, survives closing the site, works offline (local cache).
// 2) Supabase (online database): optional; when connected, every save is also sent online
//    and other devices load the same data. The public "anon" key is safe in the browser;
//    writing needs the host to sign in (database rules allow writes for signed-in users only).

import { uid } from './util.js?v=202612251534';

const DB_NAME = 'trio-football';
const STORES = ['players', 'clubs', 'games', 'searches', 'edits', 'meta'];
let idb;

function open() {
  if (idb) return Promise.resolve(idb);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => { idb = r.result; res(idb); };
    r.onerror = () => rej(r.error);
  });
}

const mem = Object.fromEntries(STORES.map(s => [s, new Map()])); // fallback if IndexedDB is blocked
let idbOk = true;

async function tx(store, mode, fn) {
  if (!idbOk) return fn(null);
  try {
    const d = await open();
    return await new Promise((res, rej) => {
      const t = d.transaction(store, mode); const os = t.objectStore(store);
      const out = fn(os);
      t.oncomplete = () => res(out?.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  } catch (e) { idbOk = false; console.warn('IndexedDB unavailable, using memory', e); return fn(null); }
}

export async function get(store, id) {
  if (!idbOk) return mem[store].get(id);
  const d = await open().catch(() => { idbOk = false; });
  if (!d) return mem[store].get(id);
  return new Promise(res => { const r = d.transaction(store).objectStore(store).get(id); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); });
}
export async function all(store) {
  if (!idbOk) return [...mem[store].values()];
  const d = await open().catch(() => { idbOk = false; });
  if (!d) return [...mem[store].values()];
  return new Promise(res => { const r = d.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); });
}
async function putLocal(store, obj) {
  if (!idbOk) { mem[store].set(obj.id, obj); return; }
  await tx(store, 'readwrite', os => os ? os.put(obj) : mem[store].set(obj.id, obj));
}
async function delLocal(store, id) {
  if (!idbOk) { mem[store].delete(id); return; }
  await tx(store, 'readwrite', os => os ? os.delete(id) : mem[store].delete(id));
}

export async function put(store, obj, { sync = true } = {}) {
  obj.updatedAt = new Date().toISOString();
  await putLocal(store, obj);
  if (sync && store !== 'meta') cloud.push(store, obj);
  return obj;
}
export async function del(store, id) {
  await delLocal(store, id);
  if (store !== 'meta') cloud.remove(store, id);
}

export async function getMeta(key, def = null) { const r = await get('meta', key); return r ? r.value : def; }
export async function setMeta(key, value) { await putLocal('meta', { id: key, value }); }

// ---------- Players: merge without losing verified or manual data ----------
const STRONG = new Set(['verified', 'manual_yes', 'manual_no', 'no_appearance']);

export function mergePlayer(old, fresh) {
  if (!old) return fresh;
  const out = { ...fresh };
  // keep host edits
  for (const k of ['customAliases', 'manual', 'customNameAr', 'customNameEn', 'customImage', 'notes', 'createdAt', 'favorite']) if (old[k] !== undefined) out[k] = old[k];
  if (old.customNameAr) out.nameAr = old.customNameAr;
  if (old.customNameEn) out.nameEn = old.customNameEn;
  if (old.customImage) out.image = old.customImage;
  // never replace a verified club with an uncertain one
  const oldByTeam = new Map((old.career || []).map(t => [t.teamId, t]));
  out.career = (fresh.career || []).map(t => {
    const o = oldByTeam.get(t.teamId);
    if (o && STRONG.has(o.status) && t.status === 'uncertain') return { ...t, status: o.status, seniorAppearance: o.seniorAppearance, keptFrom: o.fetchedAt || old.fetchedAt, apps: o.apps ?? t.apps };
    return t;
  });
  // clubs that disappeared from the source but were verified before: keep and flag for review
  for (const o of old.career || []) {
    if (!out.career.some(t => t.teamId === o.teamId) && STRONG.has(o.status)) out.career.push({ ...o, removedAtSource: true, needsReview: true });
  }
  if (!out.image && old.image) out.image = old.image;
  return out;
}

export async function savePlayer(p, reason = 'fetch') {
  const old = await get('players', p.id);
  const merged = mergePlayer(old, p);
  merged.createdAt = merged.createdAt || new Date().toISOString();
  await put('players', merged);
  if (!old) await logEdit({ type: 'player_added', target: p.id, name: p.nameAr || p.nameEn, reason });
  return merged;
}

export async function logEdit(e) {
  await put('edits', { id: uid('ed'), at: new Date().toISOString(), ...e });
}

export async function addSearch(q, resultId = '') {
  if (!q) return;
  await put('searches', { id: uid('s'), q, resultId, at: new Date().toISOString() });
}

// ---------- Supabase (online database) ----------
export const cloud = {
  cfg: null, session: null, status: 'off', queue: [], listeners: new Set(),
  on(fn) { this.listeners.add(fn); fn(this.status); },
  set(s) { this.status = s; this.listeners.forEach(f => f(s)); },

  async init() {
    this.cfg = await getMeta('supabase');
    this.session = await getMeta('supabase_session');
    this.queue = (await getMeta('sync_queue')) || [];
    if (!this.cfg?.url) {
      // site-wide config (written in config.js by the owner when deploying)
      const site = window.TRIO_CONFIG?.supabase;
      if (site?.url && site?.anonKey) this.cfg = site;
    }
    if (!this.cfg?.url) return this.set('off');
    this.set('connecting');
    try { await this.pull(); this.set(this.session ? 'on' : 'read'); this.flush(); }
    catch (e) { console.warn(e); this.set('error'); }
  },

  headers(write) {
    const h = { apikey: this.cfg.anonKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (write && this.session?.access_token ? this.session.access_token : this.cfg.anonKey);
    return h;
  },

  async refresh() {
    if (!this.session?.refresh_token) return false;
    const r = await fetch(this.cfg.url + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: this.cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: this.session.refresh_token }) });
    if (!r.ok) { this.session = null; await setMeta('supabase_session', null); return false; }
    this.session = await r.json(); await setMeta('supabase_session', this.session); return true;
  },

  async signIn(email, password) {
    const r = await fetch(this.cfg.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: this.cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error_description || j.msg || 'فشل تسجيل الدخول');
    this.session = j; await setMeta('supabase_session', j); this.set('on'); this.flush(); return j;
  },
  async signOut() { this.session = null; await setMeta('supabase_session', null); this.set(this.cfg ? 'read' : 'off'); },

  async configure(url, anonKey) {
    this.cfg = url ? { url: url.replace(/\/+$/, ''), anonKey } : null;
    await setMeta('supabase', this.cfg);
    if (this.cfg) await this.init(); else this.set('off');
  },

  async pull() {
    for (const table of ['players', 'clubs', 'games']) {
      let from = 0;
      for (;;) {
        const r = await fetch(`${this.cfg.url}/rest/v1/${table}?select=id,data,updated_at&order=id&limit=1000&offset=${from}`, { headers: this.headers(false) });
        if (!r.ok) throw new Error('Supabase ' + r.status);
        const rows = await r.json();
        for (const row of rows) {
          const local = await get(table, row.id);
          if (!local || (local.updatedAt || '') < (row.updated_at || '')) await putLocal(table, { ...row.data, id: row.id, updatedAt: row.updated_at });
        }
        if (rows.length < 1000) break; from += 1000;
      }
    }
  },

  push(table, obj) {
    if (!this.cfg?.url || !['players', 'clubs', 'games', 'searches', 'edits'].includes(table)) return;
    this.queue = this.queue.filter(q => !(q.table === table && q.id === obj.id));
    this.queue.push({ op: 'up', table, id: obj.id, at: obj.updatedAt });
    setMeta('sync_queue', this.queue); this.flush();
  },
  remove(table, id) {
    if (!this.cfg?.url) return;
    this.queue = this.queue.filter(q => !(q.table === table && q.id === id));
    this.queue.push({ op: 'del', table, id });
    setMeta('sync_queue', this.queue); this.flush();
  },

  flushing: false,
  async flush() {
    if (this.flushing || !this.cfg?.url || !this.session || !navigator.onLine) return;
    this.flushing = true;
    try {
      while (this.queue.length) {
        const job = this.queue[0];
        let r;
        if (job.op === 'del') {
          r = await fetch(`${this.cfg.url}/rest/v1/${job.table}?id=eq.${encodeURIComponent(job.id)}`, { method: 'DELETE', headers: this.headers(true) });
        } else {
          const obj = await get(job.table, job.id);
          if (!obj) { this.queue.shift(); continue; }
          r = await fetch(`${this.cfg.url}/rest/v1/${job.table}?on_conflict=id`, { method: 'POST', headers: { ...this.headers(true), Prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify({ id: obj.id, data: obj, updated_at: obj.updatedAt || new Date().toISOString() }) });
        }
        if (r.status === 401 && await this.refresh()) continue;
        if (!r.ok) { this.set('error'); console.warn('sync failed', r.status, await r.text()); break; }
        this.queue.shift(); await setMeta('sync_queue', this.queue);
      }
      if (!this.queue.length) this.set('on');
    } catch (e) { this.set('error'); }
    this.flushing = false;
  },
};
if (typeof window !== 'undefined') window.addEventListener('online', () => cloud.flush());

// ---------- Backup ----------
export async function exportAll() {
  const out = {};
  for (const s of ['players', 'clubs', 'games', 'searches', 'edits']) out[s] = await all(s);
  return { app: 'la3eb-fe-althalatha', version: 1, exportedAt: new Date().toISOString(), ...out };
}
export async function importAll(data) {
  let n = 0;
  for (const s of ['players', 'clubs', 'games', 'searches', 'edits']) for (const o of data[s] || []) {
    if (!o?.id) continue;
    if (s === 'players') { const old = await get('players', o.id); await put('players', mergePlayer(old, o)); }
    else await put(s, o);
    n++;
  }
  return n;
}

// Bulk save (one transaction) for the bundled player database; keeps host edits on existing players.
export async function putManyPlayers(list) {
  const existing = new Map((await all('players')).map(p => [p.id, p]));
  const out = list.map(p => {
    const old = existing.get(p.id);
    if (old && !old.bundled && old.fetchedAt && old.fetchedAt > (p.fetchedAt || '')) return null; // a newer live copy is already saved
    const m = mergePlayer(old, p); m.createdAt = m.createdAt || new Date().toISOString(); m.updatedAt = new Date().toISOString(); return m;
  }).filter(Boolean);
  if (!idbOk) { out.forEach(p => mem.players.set(p.id, p)); return out.length; }
  await tx('players', 'readwrite', os => { out.forEach(p => os ? os.put(p) : mem.players.set(p.id, p)); });
  return out.length;
}
