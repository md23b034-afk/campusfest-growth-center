import React, { useMemo, useState } from 'react';
import { ComposedChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { timeseries } from '../lib/engine.js';
import { n, pct, money, fmtDate, ZONE, actionText } from './shared.jsx';

export default function Campaigns({ db, ov, snap, api, asOf }) {
  const [sel, setSel] = useState('C02');
  const c = snap.campaigns.find((x) => x.id === sel);
  const src = db.campById.get(sel);
  const z = ZONE[c.zone];
  const post = snap.phase === 'post';
  const series = useMemo(() => timeseries(db, ov, { campaign: sel }).map((r) => (r.date <= asOf ? r : { date: r.date })), [db, ov, sel, asOf]);
  const T = snap.totals;
  const cmp = (v, avg, lowerBetter = true) => (v === null || avg === null ? '' : `${(v / avg).toFixed(2)}x portfolio (${lowerBetter ? (v <= avg ? 'better' : 'worse') : (v >= avg ? 'better' : 'worse')})`);
  const maxSpend = Math.max(...snap.campaigns.map((x) => x.spend), 1);
  return (
    <div>
      <div className="chips">
        {snap.campaigns.map((x) => <button key={x.id} className={`chipb ${sel === x.id ? 'on' : ''}`} onClick={() => setSel(x.id)}>{x.name} <span className={`zdot ${ZONE[x.zone][1]}`} /></button>)}
      </div>
      <div className="grid2">
        <section className="card">
          <h3>{c.name} <span className={`zone ${z[1]}`}>{z[0]}</span></h3>
          <p className="mut">{src.audience}<br />Objective: {src.objective}<br />Planned {fmtDate(src.planned_start.slice(0, 10))} to {fmtDate(src.planned_end.slice(0, 10))} | Owner {c.owner} | Channel {c.channel}</p>
          <p><b>Recommended action:</b> {actionText(c, snap)}</p>
          <div className="kv">
            <div><span>Spend</span><b>{money(c.spend)}</b><em>{pct(c.share_spend)} of total</em></div>
            <div><span>Budget cap (assumption)</span><b>{money(c.budget)}</b><em>{c.budget_used === null ? '' : `${pct(c.budget_used)} used, ${money(c.budget_left)} left`}</em></div>
            <div><span>Identified people</span><b>{n(c.identified)}</b><em>first-touch campaign</em></div>
            <div><span>Registered</span><b>{n(c.registered)}</b><em>{pct(c.conv_identified_to_registered)} of identified</em></div>
            <div><span>Confirmed / cancelled / waitlisted</span><b>{n(c.confirmed)} / {n(c.cancelled)} / {n(c.waitlisted)}</b><em>latest status as of date</em></div>
            <div><span>Verified visitors</span><b>{c.visitors ? n(c.visitors) : '-'}</b><em>{c.visitors ? `${pct(c.show_up_registered)} of registered` : 'none before the event'}</em></div>
            <div><span>Cost per registered</span><b>{money(c.cost_per_registered)}</b><em>{cmp(c.cost_per_registered, snap.base.basis === 'cost_per_registered' ? snap.base.metric : T.spend / (snap.campaigns.reduce((t, x) => t + x.registered, 0) || 1))}</em></div>
            <div><span>Cost per verified visitor</span><b>{c.cost_per_visitor ? money(c.cost_per_visitor) : '-'}</b><em>{post ? cmp(c.cost_per_visitor, snap.base.metric) : ''}</em></div>
            <div><span>Opt-out rate (of emailed)</span><b>{pct(c.opt_out_rate)}</b><em>{n(c.opted_out)} of {n(c.emailed)} emailed people</em></div>
            <div><span>Email open rate</span><b>{pct(c.open_rate)}</b><em>{n(c.emails_sent)} sent</em></div>
          </div>
          {c.reasons.length > 0 && <div className="reasons"><b>Weak signals:</b> {c.reasons.join('; ')}</div>}
          <div className="anon">
            <b>Anonymous activity: events, not people</b>
            <div className="anonrow"><span>Impressions <b>{n(c.impressions)}</b></span><span>Clicks <b>{n(c.clicks)}</b></span><span>CTR <b>{pct(c.ctr, 1)}</b></span><span>Sessions <b>{n(c.sessions)}</b></span><span>Form starts <b>{n(c.form_starts)}</b></span></div>
          </div>
          <div className="ctl">
            <label>Status <select value={c.status} onChange={(e) => api.setStatus(c.id, e.target.value)}><option>active</option><option>paused</option><option>stopped</option></select></label>
            <label>Budget cap ₹ <input type="number" className="cell" style={{ width: 100 }} defaultValue={c.budget} key={c.budget} onBlur={(e) => Number(e.target.value) !== c.budget && api.setBudget(c.id, Math.max(0, Number(e.target.value) || 0))} /></label>
          </div>
        </section>
        <section className="card">
          <h3>{c.name}: cumulative (as of {fmtDate(asOf)})</h3>
          <div style={{ height: 250 }}>
            <ResponsiveContainer>
              <ComposedChart data={series} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#ece8de" />
                <XAxis dataKey="date" tickFormatter={fmtDate} fontSize={11} minTickGap={34} />
                <YAxis yAxisId="l" fontSize={11} />
                <YAxis yAxisId="r" orientation="right" fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
                <Tooltip labelFormatter={fmtDate} formatter={(v, name) => (v === null || v === undefined ? 'n/a' : name === 'Spend (₹)' ? money(v) : n(v))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine yAxisId="l" x={asOf} stroke="#0e1a3d" strokeDasharray="3 3" />
                <Line yAxisId="l" isAnimationActive={false} dataKey="identified" name="Identified" stroke="#8fa0e4" strokeWidth={2} dot={false} />
                <Line yAxisId="l" isAnimationActive={false} dataKey="registered" name="Registered" stroke="#c4457a" strokeWidth={2.5} dot={false} />
                <Line yAxisId="l" isAnimationActive={false} dataKey="confirmed" name="Confirmed" stroke="#5c75d6" strokeWidth={2} dot={false} />
                <Line yAxisId="l" isAnimationActive={false} dataKey="visitors" name="Visitors" stroke="#1e8a52" strokeWidth={2.5} dot={false} />
                <Line yAxisId="r" isAnimationActive={false} dataKey="spend" name="Spend (₹)" stroke="#0e1a3d" strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <h3 style={{ marginTop: 14 }}>Spend vs result share across campaigns</h3>
          {snap.campaigns.map((x) => (
            <div className="sharerow" key={x.id}>
              <span>{x.name}</span>
              <div className="sbars"><div className="sb spend" style={{ width: `${(x.share_spend || 0) * 100 * 2.2}%` }} title="share of spend" /><div className="sb res" style={{ width: `${((post ? x.share_visitors : x.share_registered) || 0) * 100 * 2.2}%` }} title="share of results" /></div>
              <em>{pct(x.share_spend)} spend | {pct(post ? x.share_visitors : x.share_registered)} {post ? 'visitors' : 'registered'}</em>
            </div>
          ))}
          <p className="note"><span className="lg spend" /> share of spend <span className="lg res" /> share of {post ? 'verified visitors' : 'registered people'}</p>
        </section>
      </div>
    </div>
  );
}
