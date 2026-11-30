import React, { useMemo, useState } from 'react';
import { effectiveLedger } from '../lib/engine.js';
import { n, money, fmtDate } from './shared.jsx';

const NUM = (v) => (v === '' || Number.isNaN(Number(v)) ? 0 : Number(v));
function Cell({ value, onCommit, w = 90, step }) {
  return <input className="cell" style={{ width: w }} type="number" step={step} defaultValue={value} key={value} onBlur={(e) => { if (NUM(e.target.value) !== value) onCommit(NUM(e.target.value)); }} />;
}

export default function Plan({ db, ov, snap, api, asOf, reserve }) {
  const [camp, setCamp] = useState('C02');
  const [limit, setLimit] = useState(25);
  const [nr, setNr] = useState({ campaign_id: 'C02', date: asOf, spend: 0, impressions: 0, clicks: 0, sessions: 0, starts: 0 });
  const rows = useMemo(() => effectiveLedger(db, ov).filter((r) => r.campaign_id === camp).sort((a, b) => b.date.localeCompare(a.date)), [db, ov, camp]);
  const L = ov.ledger;
  const srcOf = (id) => db.daily.find((r) => r.activity_id === id);

  const setT = (i, k, v) => api.setTargets(ov.targets.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  const patch = (r, k, v) => {
    if (r.added) return api.setLedger({ ...L, added: L.added.map((a) => (a.id === r.id ? { ...a, [k]: v } : a)) });
    api.setLedger({ ...L, patches: { ...L.patches, [r.id]: { ...(L.patches[r.id] || {}), [k]: v } } });
  };
  const revert = (r) => { const p = { ...L.patches }; delete p[r.id]; api.setLedger({ ...L, patches: p }); };
  const remove = (r) => (r.added ? api.setLedger({ ...L, added: L.added.filter((a) => a.id !== r.id) }) : api.setLedger({ ...L, deleted: [...L.deleted, r.id] }));
  const addRow = () => { if (!nr.date) return; api.setLedger({ ...L, added: [...L.added, { id: 'MAN-' + Math.random().toString(36).slice(2, 7), ...nr, spend: NUM(nr.spend), impressions: NUM(nr.impressions), clicks: NUM(nr.clicks), sessions: NUM(nr.sessions), starts: NUM(nr.starts) }] }); setNr({ ...nr, spend: 0, impressions: 0, clicks: 0, sessions: 0, starts: 0 }); };
  const addVersion = () => api.setTargets([...ov.targets, { ...ov.targets[ov.targets.length - 1], effective_at: `${asOf}T09:00:00`, version: `Scenario ${asOf}` }].sort((a, b) => a.effective_at.localeCompare(b.effective_at)));
  const totalCaps = Object.values(ov.budgets).reduce((a, b) => a + b, 0);
  const st = ov.settings;
  return (
    <div>
      <section className="card">
        <h3>Targets and approved budget (versioned: the latest version effective on the date applies)</h3>
        <div className="scroll"><table className="tbl">
          <thead><tr><th>Version</th><th>Effective from (IST)</th><th className="r">Identified people goal</th><th className="r">Registration goal</th><th className="r">Verified visitors goal</th><th className="r">Approved budget ₹</th><th /></tr></thead>
          <tbody>{ov.targets.map((t, i) => (
            <tr key={t.effective_at + i}>
              <td><input className="cell" style={{ width: 170, textAlign: 'left' }} defaultValue={t.version} onBlur={(e) => e.target.value !== t.version && setT(i, 'version', e.target.value)} /></td>
              <td><input className="cell" style={{ width: 170, textAlign: 'left' }} defaultValue={t.effective_at} onBlur={(e) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(e.target.value) && e.target.value !== t.effective_at && api.setTargets(ov.targets.map((x, j) => (j === i ? { ...x, effective_at: e.target.value } : x)).sort((a, b) => a.effective_at.localeCompare(b.effective_at)))} /></td>
              <td className="r"><Cell value={t.identified_goal} onCommit={(v) => setT(i, 'identified_goal', v)} /></td>
              <td className="r"><Cell value={t.registration_goal} onCommit={(v) => setT(i, 'registration_goal', v)} /></td>
              <td className="r"><Cell value={t.visitors_goal} onCommit={(v) => setT(i, 'visitors_goal', v)} /></td>
              <td className="r"><Cell value={t.budget} onCommit={(v) => setT(i, 'budget', v)} w={100} /></td>
              <td>{i > 0 && <button className="ghost sm" onClick={() => api.setTargets(ov.targets.filter((_, j) => j !== i))}>Remove</button>}</td>
            </tr>))}</tbody>
        </table></div>
        <div className="sumline"><button className="ghost sm" onClick={addVersion}>Add a scenario version from {fmtDate(asOf)}</button> Source plans: launch (15 Jan) and revised (15 Mar). Edits here recalculate goals, pace and every insight.</div>
      </section>

      <div className="grid2">
        <section className="card">
          <h3>Budget caps per campaign (assumption: not in the source)</h3>
          <table className="tbl">
            <thead><tr><th>Campaign</th><th className="r">Cap ₹</th><th className="r">Spent to date</th><th className="r">Left</th></tr></thead>
            <tbody>{snap.campaigns.map((c) => (
              <tr key={c.id}><td>{c.name}</td><td className="r"><Cell value={ov.budgets[c.id]} w={90} onCommit={(v) => api.setBudget(c.id, Math.max(0, v))} /></td><td className="r">{money(c.spend)}</td><td className={`r ${c.budget_left < 0 ? 'neg' : ''}`}>{money(c.budget_left)}</td></tr>
            ))}</tbody>
          </table>
          <div className="sumline">Caps total {money(totalCaps)} | Approved budget {money(snap.goals?.budget)} | Unallocated reserve <b className={reserve < 0 ? 'neg' : ''}>{money(reserve)}</b></div>
          <p className="note">Each cap starts at the campaign's actual final spend, rounded up to ₹1,000. The remainder of the approved total is the reserve.</p>
        </section>
        <section className="card">
          <h3>Decision rules and assumptions</h3>
          <table className="tbl"><tbody>
            {[['scale_ratio', 'Scale at or below (x portfolio avg cost)', 0.05], ['stop_ratio', 'Stop at or above (x portfolio avg cost)', 0.05], ['relative_flag', 'Weak signal if below (x portfolio rate)', 0.05], ['optout_flag', 'Opt-out rate flag (share of emailed)', 0.01], ['show_up', 'Show-up assumption before the event (of confirmed)', 0.01], ['marginal_factor', 'Marginal cost factor for what-ifs', 0.05]].map(([k, label, step]) => (
              <tr key={k}><td>{label}</td><td className="r"><Cell value={st[k]} step={step} w={80} onCommit={(v) => api.setSetting(k, v)} /></td></tr>))}
          </tbody></table>
          <p className="note">Show-up before the event is a planning assumption. Real show-up is only known after the check-ins start.</p>
        </section>
      </div>

      <section className="card">
        <h3>Marketing ledger (daily campaign records). Edit, add or hide rows; analytics update immediately.</h3>
        <div className="rowflex wrap">
          <label>Campaign <select value={camp} onChange={(e) => setCamp(e.target.value)}>{db.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <span className="mut">{rows.length} rows. Showing latest {Math.min(limit, rows.length)}. Rows after {fmtDate(asOf)} are ignored in the snapshot.</span>
          {rows.length > limit && <button className="ghost sm" onClick={() => setLimit(limit + 25)}>Show more</button>}
        </div>
        <div className="scroll"><table className="tbl">
          <thead><tr><th>Date</th><th className="r">Net spend ₹</th><th className="r">Impressions</th><th className="r">Clicks</th><th className="r">Sessions</th><th className="r">Form starts</th><th /></tr></thead>
          <tbody>{rows.slice(0, limit).map((r) => (
            <tr key={r.id} className={r.date > asOf ? 'empty' : ''}>
              <td>{r.date}{r.added && <span className="badge neutral">added</span>}{r.edited && <span className="badge warnb">edited</span>}</td>
              <td className="r"><Cell value={r.spend} w={90} onCommit={(v) => patch(r, 'spend', v)} /></td>
              <td className="r"><Cell value={r.impressions} w={80} onCommit={(v) => patch(r, 'impressions', v)} /></td>
              <td className="r"><Cell value={r.clicks} w={70} onCommit={(v) => patch(r, 'clicks', v)} /></td>
              <td className="r"><Cell value={r.sessions} w={70} onCommit={(v) => patch(r, 'sessions', v)} /></td>
              <td className="r"><Cell value={r.starts} w={70} onCommit={(v) => patch(r, 'starts', v)} /></td>
              <td>{r.edited && <button className="ghost sm" title={`source spend ${srcOf(r.id)?.marketing_spend_inr}`} onClick={() => revert(r)}>Revert</button>} <button className="ghost sm" onClick={() => remove(r)}>{r.added ? 'Delete' : 'Hide'}</button></td>
            </tr>))}</tbody>
        </table></div>
        <div className="rowflex wrap" style={{ marginTop: 10 }}>
          <b>Add a row</b>
          <select value={nr.campaign_id} onChange={(e) => setNr({ ...nr, campaign_id: e.target.value })}>{db.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input type="date" value={nr.date} min={db.event.history_start} onChange={(e) => setNr({ ...nr, date: e.target.value })} />
          {['spend', 'impressions', 'clicks', 'sessions', 'starts'].map((k) => <input key={k} className="cell" style={{ width: 90 }} type="number" placeholder={k} value={nr[k] || ''} onChange={(e) => setNr({ ...nr, [k]: e.target.value })} title={k} />)}
          <button className="primary" onClick={addRow}>Add</button>
        </div>
        <p className="note">Negative spend is a vendor credit. The original rows are never changed: edits are an overlay and "Reset to original data" removes them. Registrations and check-ins come from the source and are read-only.</p>
      </section>
    </div>
  );
}
