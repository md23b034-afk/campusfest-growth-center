// Persistence of the team's edits (the "overlay"): targets, budget caps, campaign status, ledger edits, settings, tasks.
// The original dataset is never modified. "Reset to original data" simply restores the default overlay.
// Supabase when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set, otherwise localStorage.
import { buildDb, defaultOverlay } from './engine.js';

const LS = 'campusfest-overlay-v1';
const env = import.meta.env || {};
const URL_ = env.VITE_SUPABASE_URL, KEY_ = env.VITE_SUPABASE_ANON_KEY;
export const storeMode = () => (URL_ && KEY_ ? 'supabase' : 'local');
const SECTIONS = ['targets', 'budgets', 'status', 'ledger', 'settings', 'tasks'];

let sbp = null;
const sb = () => (sbp ||= import('@supabase/supabase-js').then(({ createClient }) => createClient(URL_, KEY_)));
const fail = (r) => { if (r.error) throw new Error(r.error.message || String(r.error)); return r; };

export async function loadDb() {
  const res = await fetch(`${import.meta.env.BASE_URL || '/'}attendee.json`);
  if (!res.ok) throw new Error('Could not load attendee.json');
  return buildDb(await res.json());
}

export async function loadOverlay(db) {
  const def = defaultOverlay(db);
  if (storeMode() === 'local') {
    try { const raw = localStorage.getItem(LS); if (raw) return { ...def, ...JSON.parse(raw) }; } catch { /* fall through */ }
    return def;
  }
  const c = await sb();
  const r = fail(await c.from('kv').select('*'));
  if (!r.data.length) { await saveAll(def); return def; }
  const m = Object.fromEntries(r.data.map((x) => [x.key, x.value]));
  return { ...def, ...m };
}

async function saveAll(ov) {
  const c = await sb();
  fail(await c.from('kv').upsert(SECTIONS.map((key) => ({ key, value: ov[key] }))));
}

// Save only the sections that changed.
export async function saveOverlay(ov, changed) {
  if (storeMode() === 'local') { localStorage.setItem(LS, JSON.stringify(ov)); return; }
  const c = await sb();
  fail(await c.from('kv').upsert([].concat(changed).map((key) => ({ key, value: ov[key] }))));
}

export async function resetOverlay(db) {
  const def = defaultOverlay(db);
  if (storeMode() === 'local') { localStorage.removeItem(LS); return def; }
  await saveAll(def);
  return def;
}
