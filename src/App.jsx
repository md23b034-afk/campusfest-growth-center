import React, { useEffect, useMemo, useState } from 'react';
import { loadDb, loadOverlay, saveOverlay, resetOverlay, storeMode } from './lib/store.js';
import { snapshot, timeseries, insights, briefing, reserveOf, SUGGESTED_DATES, addDays } from './lib/engine.js';
import { applyProposal } from './lib/tools.js';
import Overview from './components/Overview.jsx';
import Campaigns from './components/Campaigns.jsx';
import Plan from './components/Plan.jsx';
import Tasks from './components/Tasks.jsx';
import Chat from './components/Chat.jsx';
import { fmtDate } from './components/shared.jsx';

const TABS = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['plan', 'Plan and data'], ['tasks', 'Tasks']];
const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
const tabFromHash = () => { const h = location.hash.replace('#', ''); return TABS.some(([k]) => k === h) ? h : 'overview'; };

export default function App() {
  const [db, setDb] = useState(null);
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState('');
  const [tab, setTabState] = useState(tabFromHash);
  const [asOf, setAsOf] = useState(() => localStorage.getItem('cf-asof') || '2025-03-31');
  const [chat, setChat] = useState(true);
  const [ask, setAsk] = useState(null);
  const [toast, setToast] = useState('');

  const setTab = (t) => { setTabState(t); history.replaceState(null, '', '#' + t); window.scrollTo({ top: 0 }); };
  useEffect(() => { (async () => { try { const d = await loadDb(); setDb(d); setOv(await loadOverlay(d)); } catch (e) { setErr('Could not load: ' + e.message); } })(); }, []);
  useEffect(() => { localStorage.setItem('cf-asof', asOf); }, [asOf]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 2600); return () => clearTimeout(t); }, [toast]);

  const snap = useMemo(() => (db && ov ? snapshot(db, ov, asOf) : null), [db, ov, asOf]);
  const series = useMemo(() => (db && ov ? timeseries(db, ov, {}) : null), [db, ov]);
  const ins = useMemo(() => (snap ? insights(snap, ov) : []), [snap, ov]);
  const brief = useMemo(() => (snap ? briefing(snap, ov) : null), [snap, ov]);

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
    addTask: (t) => { commit({ ...ov, tasks: [...ov.tasks, { id: 't' + Math.random().toString(36).slice(2, 8), status: 'todo', source: 'manual', ...t }] }, 'tasks'); setToast('Task added'); },
    updateTask: (id, p) => commit({ ...ov, tasks: ov.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) }, 'tasks'),
    removeTask: (id) => commit({ ...ov, tasks: ov.tasks.filter((t) => t.id !== id) }, 'tasks'),
    applyProposal: (p) => { const r = applyProposal(db, ov, asOf, p); if (r.error) return { error: r.error }; commit(r.overlay, r.changed); setToast('Saved'); return { ok: true }; },
    reset: async () => { if (!confirm('Restore the original data and plan? Your edits will be lost.')) return; try { setOv(await resetOverlay(db)); setErr(''); setToast('Original data restored'); } catch (e) { setErr('Reset failed: ' + e.message); } },
    askAnalyst: (text) => { setChat(true); setAsk({ text, n: Date.now() }); },
  };

  if (err && !ov) return <div className="boot err">{err}</div>;
  if (!ov || !snap) return <div className="boot"><div className="spin" />Loading CampusFest data...</div>;

  const hs = db.event.history_start, he = db.event.history_end, total = diffDays(hs, he);
  const pos = (d) => `${(diffDays(hs, d) / total) * 100}%`;
  const high = ins.filter((i) => i.sev === 'high').length;
  const phaseLabel = { pre: 'Before the event', during: 'Event days', post: 'After the event' }[snap.phase];
  const shift = (n) => { const v = addDays(asOf, n); if (v >= hs && v <= he) setAsOf(v); };
  return (
    <div className={`shell ${chat ? 'with-chat' : ''}`}>
      <div className="sticky">
        <header className="top">
          <div>
            <div className="brand"><span className="logo">CF</span>{db.event.name} Growth Center</div>
            <div className="sub">Challenge A: attendee growth <span className="dot">|</span> {snap.target_version} <span className="dot">|</span> <b className={`ph ph-${snap.phase}`}>{phaseLabel}</b></div>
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
            <select className="preset" value="" onChange={(e) => e.target.value && setAsOf(e.target.value)} aria-label="Jump to a date">
              <option value="">Jump to...</option>
              {SUGGESTED_DATES.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
            </select>
            <span className={`pill ${storeMode()}`} title={storeMode() === 'supabase' ? 'Edits saved to Supabase' : 'Edits saved in this browser only'}>{storeMode() === 'supabase' ? 'Supabase' : 'Local mode'}</span>
            <button className="ghost" onClick={api.reset}>Reset data</button>
            <button className="primary" onClick={() => setChat(!chat)}>{chat ? 'Hide analyst' : 'Ask the analyst'}</button>
          </div>
        </header>
        <div className="timeline" aria-label="Timeline">
          <input type="range" min="0" max={total} value={diffDays(hs, asOf)} onChange={(e) => setAsOf(addDays(hs, Number(e.target.value)))} aria-label="Select date on the timeline" />
          <div className="marks">
            <span style={{ left: '0%' }}>{fmtDate(hs)}</span>
            <span style={{ left: pos('2025-03-15') }} className="m-plan">15 Mar: revised plan</span>
            <span style={{ left: pos(db.event.starts_at.slice(0, 10)) }} className="m-event">12-13 Apr: event</span>
            <span style={{ left: '100%', transform: 'translateX(-100%)' }}>{fmtDate(he)}</span>
          </div>
        </div>
        <nav className="tabs">
          {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{k === 'overview' && high > 0 ? <span className="badge">{high}</span> : null}</button>)}
        </nav>
      </div>
      {err && <div className="banner">{err}</div>}
      <main>
        {tab === 'overview' && <Overview db={db} ov={ov} snap={snap} series={series} ins={ins} brief={brief} asOf={asOf} go={setTab} api={api} />}
        {tab === 'campaigns' && <Campaigns db={db} ov={ov} snap={snap} api={api} asOf={asOf} />}
        {tab === 'plan' && <Plan db={db} ov={ov} snap={snap} api={api} asOf={asOf} reserve={reserveOf(ov)} />}
        {tab === 'tasks' && <Tasks db={db} ov={ov} api={api} asOf={asOf} />}
        <footer className="pagefoot">Data: CampusFest 2025 attendee records (synthetic), 15 Jan to 20 Apr 2025. Attendance = admitted + verified + external, distinct people. Daily campaign counts are anonymous events, not people. Budget caps, show-up before the event and zone thresholds are editable assumptions.</footer>
      </main>
      {chat && <aside className="chat"><Chat ov={ov} asOf={asOf} onApply={api.applyProposal} ask={ask} /></aside>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
