import React from 'react';
import { ComposedChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ResponsiveContainer, ReferenceLine } from 'recharts';
import { n, pct, money, fmtDate, ZONE, actionText, Tile } from './shared.jsx';

const SEV = { high: 'Act now', opp: 'Opportunity', med: 'Watch', low: 'Note', ok: 'On track' };

function Bar({ label, value, goal, color, note }) {
  const w = goal ? Math.min(100, (value / goal) * 100) : 100;
  return (
    <div className="fb">
      <div className="fbh"><span>{label}</span><span><b>{n(value)}</b>{goal ? <> of {n(goal)} <em>({Math.round((value / goal) * 100)}%)</em></> : null}{note ? <em> {note}</em> : null}</span></div>
      <div className="fbt"><div className="fbf" style={{ width: `${w}%`, background: color }} /></div>
    </div>
  );
}

export default function Overview({ db, ov, snap, series, ins, brief, asOf, go, api }) {
  const t = snap.totals, g = snap.goals, p = snap.projection, post = snap.phase === 'post', pre = snap.phase === 'pre';
  const visVal = pre ? p.visitors : t.visitors;
  const cut = series.map((r) => (r.date <= asOf ? r : { date: r.date, identified_goal: r.identified_goal, registration_goal: r.registration_goal, visitors_goal: r.visitors_goal, budget: r.budget }));
  const ev = [db.event.starts_at.slice(0, 10), db.event.ends_at.slice(0, 10)];
  const dateTick = (d) => fmtDate(d);
  const KIND = { stop: ['Stop', 'k-stop'], scale: ['Scale', 'k-scale'], pace: ['Pace', 'k-pace'] };
  return (
    <div>
      <section className="brief">
        <div className="brief-h"><span className="brief-tag">Briefing as of {fmtDate(asOf)}</span><p>{brief.headline}</p></div>
        {brief.actions.length > 0 && (
          <div className="acts">
            {brief.actions.map((a, i) => (
              <div className={`act-card ${KIND[a.kind][1]}`} key={i}>
                <div className="act-t"><span className="act-k">{KIND[a.kind][0]}</span>{a.title}</div>
                <div className="act-d">{a.detail}</div>
                <div className="act-b">
                  <button className="primary sm" onClick={() => api.askAnalyst(a.question)}>Ask the analyst</button>
                  {a.task && <button className="ghost sm" onClick={() => api.addTask(a.task)}>Add as task</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="tiles">
        <Tile label="Identified external people" value={n(t.identified)} sub={g ? `goal ${n(g.identified.goal)} (${pct(g.identified.pct_of_goal)})${pre ? ` | pace ${pct(g.identified.pace)}` : ''}` : ''} tone={g && pre && g.identified.pace < 0.9 ? 'warn' : 'good'} hint="Distinct external people in the People table first seen on or before the date. Internal, staff and test people are excluded." />
        <Tile hint="Distinct external people with a registration created on or before the date, in any status." label="Registered people" value={n(t.registered)} sub={g ? `goal ${n(g.registered.goal)} (${pct(g.registered.pct_of_goal)})${pre ? ` | pace ${pct(g.registered.pace)}` : ''}` : ''} tone={g && (pre ? g.registered.pace < 0.9 : g.registered.pct_of_goal < 1) ? 'bad' : 'good'} />
        <Tile hint="Verified visitor = distinct external person with an admitted AND verified check-in. Before the event this is an assumption-based projection." label={pre ? 'Projected verified visitors' : 'Verified external visitors'} value={n(visVal)} sub={g ? `goal ${n(g.visitors.goal)} | ${visVal - g.visitors.goal >= 0 ? '+' : ''}${n(visVal - g.visitors.goal)}${pre ? ' (assumption)' : snap.phase === 'during' ? ' (so far)' : ''}` : ''} tone={g && visVal < g.visitors.goal ? 'bad' : 'good'} />
        <Tile hint="Net posted marketing spend (debits minus credits) up to the date, against the approved budget in force." label="Marketing spend" value={money(t.spend)} sub={g ? `${pct(g.spend.pct)} of ${money(g.budget)} approved` : ''} tone={g && g.spend.pct > 1 ? 'bad' : ''} />
        <Tile label={post ? 'Cost per verified visitor' : 'Cost per registered person'} value={money(post ? t.cost_per_visitor : t.cost_per_registered)} sub={`portfolio average, ${post ? 'incl. walk-ins' : 'to date'}`} />
        <Tile label={post ? 'Show-up of registered' : 'Confirmed of registered'} value={pct(post ? t.show_up_registered : t.confirm_rate)} sub={post ? `${n(t.visitors_registered)} of ${n(t.registered)} attended` : `${n(t.confirmed)} confirmed, ${n(t.cancelled)} cancelled`} />
      </section>

      <div className="grid2">
        <section className="card">
          <h3>People funnel (as of {fmtDate(asOf)})</h3>
          <Bar label="Identified external people" value={t.identified} goal={g?.identified.goal} color="#8fa0e4" />
          <Bar label="Engaged (any identified action)" value={t.engaged} goal={g?.identified.goal} color="#7b8fe0" />
          <Bar label="Registered" value={t.registered} goal={g?.registered.goal} color="#5c75d6" />
          <Bar label="Confirmed (latest status)" value={t.confirmed} goal={g?.registered.goal} color="#4361cc" />
          <Bar label={pre ? 'Projected verified visitors' : 'Verified external visitors'} value={visVal} goal={g?.visitors.goal} color="#2f4fc5" note={pre ? '(assumption)' : ''} />
          <div className="anon">
            <b>Anonymous activity: events, not people</b>
            <div className="anonrow">
              <span>Impressions <b>{n(t.impressions)}</b></span><span>Clicks <b>{n(t.clicks)}</b></span><span>Landing sessions <b>{n(t.sessions)}</b></span><span>Form starts <b>{n(t.form_starts)}</b></span>
            </div>
            <div className="mut">Summed reach ({n(t.reach_sum)}) is not unique people and does not prove attendance.</div>
          </div>
          {pre && <p className="note">Projection: current registrations plus the last-14-day rate to the event, x confirmation rate x {pct(p.show_up_assumption)} show-up assumption. Walk-ins excluded.</p>}
        </section>

        <section className="card">
          <h3>Cumulative people vs goals</h3>
          <div style={{ height: 270 }}>
            <ResponsiveContainer>
              <ComposedChart data={cut} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#ece8de" />
                <XAxis dataKey="date" tickFormatter={dateTick} fontSize={11} minTickGap={34} />
                <YAxis fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
                <Tooltip labelFormatter={dateTick} formatter={(v) => (v === null || v === undefined ? 'n/a' : n(v))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine x={asOf} stroke="#0e1a3d" strokeDasharray="3 3" label={{ value: 'as of', fontSize: 10, position: 'insideTopLeft' }} />
                <ReferenceLine x={ev[0]} stroke="#c4457a" strokeDasharray="2 4" label={{ value: 'event', fontSize: 10, position: 'insideTopRight', fill: '#c4457a' }} />
                <Line isAnimationActive={false} dataKey="identified_goal" name="Identified goal" stroke="#8fa0e4" strokeDasharray="5 4" dot={false} />
                <Line isAnimationActive={false} dataKey="registration_goal" name="Registration goal" stroke="#c4457a" strokeDasharray="5 4" dot={false} />
                <Line isAnimationActive={false} dataKey="visitors_goal" name="Visitor goal" stroke="#1e8a52" strokeDasharray="5 4" dot={false} />
                <Line isAnimationActive={false} dataKey="identified" name="Identified" stroke="#5c75d6" strokeWidth={2} dot={false} connectNulls={false} />
                <Line isAnimationActive={false} dataKey="registered" name="Registered" stroke="#c4457a" strokeWidth={2.5} dot={false} />
                <Line isAnimationActive={false} dataKey="visitors" name="Verified visitors" stroke="#1e8a52" strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="note">Dashed lines are the goals in force on each date: the plan changes on 15 Mar. Nothing after the "as of" date is shown.</p>
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <h3>Spend vs approved budget</h3>
          <div style={{ height: 190 }}>
            <ResponsiveContainer>
              <ComposedChart data={cut.map((r) => ({ ...r, spend: r.date <= asOf ? r.spend : null }))} margin={{ top: 6, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#ece8de" />
                <XAxis dataKey="date" tickFormatter={dateTick} fontSize={11} minTickGap={34} />
                <YAxis fontSize={11} tickFormatter={(v) => `${v / 1000}k`} />
                <Tooltip labelFormatter={dateTick} formatter={(v) => (v === null || v === undefined ? 'n/a' : money(v))} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line isAnimationActive={false} dataKey="budget" name="Approved budget" stroke="#b4372a" strokeDasharray="5 4" dot={false} />
                <Line isAnimationActive={false} dataKey="spend" name="Cumulative net spend" stroke="#0e1a3d" strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card">
          <h3>Data handling (as of {fmtDate(asOf)})</h3>
          <ul className="dq">
            <li><b>{Object.values(snap.dq).reduce((a, b) => a + b, 0)}</b> repeated import rows removed ({Object.entries(snap.dq).filter(([, v]) => v).map(([k, v]) => `${k.replace('_', ' ')}: ${v}`).join(', ')}).</li>
            <li><b>{n(snap.exclusions.people_non_external)}</b> internal, staff or test people and <b>{n(snap.exclusions.registrations_internal_excluded)}</b> internal registrations excluded from attendee counts.</li>
            <li>Admitted but not external: <b>{Object.entries(snap.exclusions.admitted_not_external).map(([k, v]) => `${v} ${k}`).join(', ') || 'none yet'}</b>. Denied: <b>{snap.exclusions.denied}</b>. Pending or unverified: <b>{snap.exclusions.pending_or_unverified}</b>.</li>
            <li>Verified admissions by source: <b>{snap.exclusions.scanner_admissions}</b> scanner, <b>{snap.exclusions.manual_admissions}</b> manual (people counted once).</li>
            <li><b>{n(snap.unattributed.visitors)}</b> walk-in visitors have no campaign. Attribution is first-touch (recorded source).</li>
          </ul>
        </section>
      </div>

      <section className="card">
        <h3>What the data says</h3>
        <ul className="ins">
          {ins.map((i, k) => (
            <li key={k} className={`sev-${i.sev}`}><span className="sevtag">{SEV[i.sev]}</span><div><b>{i.title}</b><div className="det">{i.detail}</div></div></li>
          ))}
        </ul>
        <button className="ghost" onClick={() => go('tasks')}>Open tasks</button>
      </section>

      <section className="card">
        <h3>Campaign scorecard (decision basis: {snap.base.basis_label}, portfolio average {money(snap.base.metric)} across attributed campaigns)</h3>
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>Campaign</th><th>Zone</th><th className="r">Spend</th><th className="r">Registered</th><th className="r">Visitors</th><th className="r">Conv.</th><th className="r">Confirm</th><th className="r">Show-up</th><th className="r">Opt-out</th><th className="r">Cost / reg.</th><th className="r">Cost / visitor</th><th>Recommended action</th></tr></thead>
            <tbody>
              {snap.campaigns.map((c) => {
                const z = ZONE[c.zone];
                return (
                  <tr key={c.id}>
                    <td><b>{c.name}</b><div className="mut">{c.channel} | {c.owner}{c.status !== 'active' ? ` | ${c.status}` : ''}</div></td>
                    <td><span className={`zone ${z[1]}`}>{z[0]}</span></td>
                    <td className="r">{money(c.spend)}<div className="mut">cap {money(c.budget)}</div></td>
                    <td className="r">{n(c.registered)}<div className="mut">{pct(c.share_registered)} of total</div></td>
                    <td className="r">{c.visitors ? n(c.visitors) : '-'}</td>
                    <td className="r">{pct(c.conv_identified_to_registered)}</td>
                    <td className="r">{pct(c.confirm_rate)}</td>
                    <td className="r">{c.show_up_registered !== null && c.visitors ? pct(c.show_up_registered) : '-'}</td>
                    <td className="r">{pct(c.opt_out_rate)}</td>
                    <td className="r">{money(c.cost_per_registered)}</td>
                    <td className="r">{c.cost_per_visitor ? money(c.cost_per_visitor) : '-'}</td>
                    <td className="act">{actionText(c, snap)}</td>
                  </tr>
                );
              })}
              <tr className="tot"><td><b>Total</b><div className="mut">incl. {n(snap.unattributed.visitors)} walk-ins</div></td><td /><td className="r">{money(t.spend)}</td><td className="r">{n(t.registered)}</td><td className="r">{t.visitors ? n(t.visitors) : '-'}</td><td className="r">{pct(t.conv_identified_to_registered)}</td><td className="r">{pct(t.confirm_rate)}</td><td className="r">{t.visitors ? pct(t.show_up_registered) : '-'}</td><td className="r">{pct(t.opt_out_rate)}</td><td className="r">{money(t.cost_per_registered)}</td><td className="r">{t.visitors ? money(t.cost_per_visitor) : '-'}</td><td /></tr>
            </tbody>
          </table>
        </div>
        <p className="note">Zones: Scale at 0.70x the portfolio average or better with no weak signal; Stop at 1.5x or worse; Change when a secondary signal is weak (registration conversion, confirmation, show-up, opt-out above 20%). Thresholds are editable in Plan and data. Association, not proof of cause.</p>
      </section>
    </div>
  );
}
