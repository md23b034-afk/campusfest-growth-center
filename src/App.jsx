import React, { useEffect, useMemo, useState } from 'react';
import { loadDb, loadOverlay, saveOverlay, resetOverlay, storeMode } from './lib/store.js';
import { snapshot, timeseries, insights, reserveOf, SUGGESTED_DATES } from './lib/engine.js';
import { applyProposal } from './lib/tools.js';
import Overview from './components/Overview.jsx';
import Campaigns from './components/Campaigns.jsx';
import Plan from './components/Plan.jsx';
import Tasks from './components/Tasks.jsx';
import Chat from './components/Chat.jsx';

const TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['plan', 'Plan and data'], ['tasks', 'Tasks']];

export default function App() {
  const [db, setDb] = useState(null);
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useState('overview');
  const [asOf, setAsOf] = useState(() => localStorage.getItem('cf-asof') || '2025-03-31');
  const [chat, setChat] = useState(true);

  useEffect(() => { (async () => { try { const d = await loadDb(); setDb(d); setOv(await loadOverlay(d)); } catch (e) { setErr('Could not load: ' + e.message); } })(); }, []);
  useEffect(() => { localStorage.setItem('cf-asof', asOf); }, [asOf]);

  const snap = useMemo(() => (db && ov ? snapshot(db, ov, asOf) : null), [db, ov, asOf]);
  const series = useMemo(() => (db && ov ? timeseries(db, ov, {}) : null), [db, ov]);
  const ins = useMemo(() => (snap ? insights(snap, ov) : []), [snap, ov]);

  async function commit(next, changed) {
    setOv(next);
    try { await saveOverlay(next, changed); setErr(''); } catch (e) { setErr('Save failed: ' + e.message); }
  }
  const api = {
    update: (patch, changed) => commit({ ...ov, ...patch }, changed),
    setBudget: (id, v) => commit({ ...ov, budgets: { ...ov.budgets, [id]: v } }, 'budgets'),
    setStatus: (id, v) => commit({ ...ov, status: { ...ov.status, [id]: v } }, 'status'),
    setSetting: (k, v) => commit({ ...ov, settings: { ...ov.settings, [k]: v } }, 'settings'),
    setTargets: (targets) => commit({ ...ov, targets }, 'targets'),
    setLedger: (ledger) => commit({ ...ov, ledger }, 'ledger'),
    addTask: (t) => commit({ ...ov, tasks: [...ov.tasks, { id: 't' + Math.random().toString(36).slice(2, 8), status: 'todo', source: 'manual', ...t }] }, 'tasks'),
    updateTask: (id, p) => commit({ ...ov, tasks: ov.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) }, 'tasks'),
    removeTask: (id) => commit({ ...ov, tasks: ov.tasks.filter((t) => t.id !== id) }, 'tasks'),
    applyProposal: (p) => { const r = applyProposal(db, ov, asOf, p); if (r.error) return { error: r.error }; commit(r.overlay, r.changed); return { ok: true }; },
    reset: async () => { if (!confirm('Restore the original data and plan? Your edits will be lost.')) return; try { setOv(await resetOverlay(db)); setErr(''); } catch (e) { setErr('Reset failed: ' + e.message); } },
  };

  if (err && !ov) return <div className="boot err">{err}</div>;
  if (!ov || !snap) return <div className="boot">Loading CampusFest data...</div>;

  const hs = db.event.history_start, he = db.event.history_end;
  const high = ins.filter((i) => i.sev === 'high').length;
  const phaseLabel = { pre: 'Before the event', during: 'Event days', post: 'After the event' }[snap.phase];
  const shift = (n) => { const t = new Date(asOf + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); const v = t.toISOString().slice(0, 10); if (v >= hs && v <= he) setAsOf(v); };
  return (
    <div className={`shell ${chat ? 'with-chat' : ''}`}>
      <header className="top">
        <div>
          <div className="brand">{db.event.name} Growth Center</div>
          <div className="sub">Challenge A: attendee growth | {snap.target_version} | {phaseLabel}</div>
        </div>
        <div className="top-r">
          <div className="datebox">
            <span>As of (end of day, IST)</span>
            <div className="dctl">
              <button className="ghost sm" onClick={() => shift(-7)} title="Back 7 days">-7d</button>
              <input type="date" min={hs} max={he} value={asOf} onChange={(e) => e.target.value >= hs && e.target.value <= he && setAsOf(e.target.value)} />
              <button className="ghost sm" onClick={() => shift(7)} title="Forward 7 days">+7d</button>
            </div>
          </div>
          <select className="preset" value="" onChange={(e) => e.target.value && setAsOf(e.target.value)}>
            <option value="">Jump to...</option>
            {SUGGESTED_DATES.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
          </select>
          <span className={`pill ${storeMode()}`} title={storeMode() === 'supabase' ? 'Edits saved to Supabase' : 'Edits saved in this browser only'}>{storeMode() === 'supabase' ? 'Supabase' : 'Local mode'}</span>
          <button className="ghost" onClick={api.reset}>Reset to original data</button>
          <button className="primary" onClick={() => setChat(!chat)}>{chat ? 'Hide analyst' : 'Ask the analyst'}</button>
        </div>
      </header>
      <nav className="tabs">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'overview' && high > 0 ? <span className="badge">{high}</span> : null}</button>)}
      </nav>
      {err && <div className="banner">{err}</div>}
      <main>
        {tab === 'overview' && <Overview db={db} ov={ov} snap={snap} series={series} ins={ins} asOf={asOf} go={setTab} />}
        {tab === 'campaigns' && <Campaigns db={db} ov={ov} snap={snap} api={api} asOf={asOf} />}
        {tab === 'plan' && <Plan db={db} ov={ov} snap={snap} api={api} asOf={asOf} reserve={reserveOf(ov)} />}
        {tab === 'tasks' && <Tasks db={db} ov={ov} api={api} asOf={asOf} />}
      </main>
      {chat && <aside className="chat"><Chat ov={ov} asOf={asOf} onApply={api.applyProposal} /></aside>}
    </div>
  );
}
