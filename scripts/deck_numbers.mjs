// Computes every number used in the strategy deck from the real dataset, using the same engine as the app.
import fs from 'node:fs';
import { buildDb, defaultOverlay, snapshot, timeseries } from '../src/lib/engine.js';
const db = buildDb(JSON.parse(fs.readFileSync(new URL('../public/attendee.json', import.meta.url))));
const ov = defaultOverlay(db);
const fin = snapshot(db, ov, '2025-04-20'), mid = snapshot(db, ov, '2025-03-31');
const by = Object.fromEntries(fin.campaigns.map((c) => [c.id, c]));
const vpr = (id) => by[id].visitors / by[id].spend; // visitors per rupee, actual average
const eff = ['C05', 'C06', 'C04', 'C07'];           // referrals, organic, college, community
const mix = { C05: 0.35, C06: 0.3, C04: 0.25, C07: 0.1 }; // how moved money is split (assumption)
const out = { final: { identified: fin.totals.identified, registered: fin.totals.registered, confirmed: fin.totals.confirmed, visitors: fin.totals.visitors, visitors_reg: fin.totals.visitors_registered, walkins: fin.unattributed.visitors, spend: fin.totals.spend, cpv: fin.totals.cost_per_visitor, showup_conf: fin.totals.show_up_confirmed, showup_reg: fin.totals.show_up_registered, cancelled: fin.totals.cancelled, waitlisted: fin.totals.waitlisted, interested: fin.totals.interested, optout: fin.totals.opted_out, emailed: fin.totals.emailed },
  goals: fin.goals, base_avg_cpv: fin.base.metric, campaigns: fin.campaigns.map((c) => ({ id: c.id, name: c.name, spend: c.spend, identified: c.identified, registered: c.registered, confirmed: c.confirmed, visitors: c.visitors, show_up: c.show_up_registered, cpv: c.cost_per_visitor, cpr: c.cost_per_registered, opt: c.opt_out_rate, conv: c.conv_identified_to_registered, conf: c.confirm_rate, share_spend: c.share_spend, share_vis: c.share_visitors, zone: c.zone })),
  mid: { base: mid.base.metric, campaigns: mid.campaigns.map((c) => ({ id: c.id, name: c.name, cpr: c.cost_per_registered, ratio: c.ratio, zone: c.zone, opt: c.opt_out_rate })), goals: mid.goals, projection: mid.projection } };
// scenario levers. Moved money performs at (factor x) the channel's average cost per visitor: base is conservative (2.0x), stretch is 1.3x.
const gainPer = (m, mf) => eff.reduce((t, id) => t + m * mix[id] * vpr(id) / mf, 0);
const lost = (mv) => Object.entries(mv).reduce((t, [id, m]) => t + m * vpr(id), 0);
const reserve = 26000, confirmed = fin.totals.confirmed, V0 = fin.totals.visitors;
const base_move = { C02: 40000 }, stretch_move = { C02: 50000, C03: 30000 };
const scen = (mv, mf, pts) => {
  const moved = Object.values(mv).reduce((a, b) => a + b, 0);
  const gRes = gainPer(reserve, mf), gMove = gainPer(moved, mf), lMove = lost(mv), gShow = confirmed * pts;
  return { mf, moved, reserve, pts, from_reserve: gRes, moved_gain: gMove, moved_loss: lMove, net_realloc: gMove - lMove, showup: gShow, total: V0 + gRes + gMove - lMove + gShow,
    extra_identified_needed: (gRes + gMove) / (eff.reduce((t, id) => t + by[id].visitors, 0) / eff.reduce((t, id) => t + by[id].identified, 0)) };
};
const B = scen(base_move, 2.0, 0.03), St = scen(stretch_move, 1.3, 0.06);
out.lever = { V0, base: B, stretch: St, mix, eff_identified_2025: eff.reduce((t, id) => t + by[id].identified, 0) };
// idea contributions (visitors)
const recov = (fin.totals.cancelled + fin.totals.waitlisted) * 0.25 * fin.totals.show_up_confirmed;
out.ideas = { recov: Math.round(recov), optout: 0 };
// cost per visitor averages of efficient group and expensive group
const grp = (ids) => { const s = ids.reduce((t, i) => t + by[i].spend, 0), v = ids.reduce((t, i) => t + by[i].visitors, 0); return { spend: s, visitors: v, cpv: s / v, show_up: ids.reduce((t, i) => t + by[i].visitors_registered, 0) / ids.reduce((t, i) => t + by[i].registered, 0), share_spend: s / fin.totals.spend, share_vis: v / fin.totals.visitors }; };
out.groups = { expensive: grp(['C02', 'C03']), efficient: grp(['C05', 'C06', 'C04', 'C07']), ambassadors: grp(['C01']) };
// pace curve at 31 Mar vs straight-line
out.series = timeseries(db, ov, {}).filter((_, i) => i % 7 === 0).map((r) => ({ date: r.date, registered: r.registered, rg: r.registration_goal, vg: r.visitors_goal }));
fs.writeFileSync(new URL('../data/deck_numbers.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ final: out.final, lever: out.lever, groups: out.groups, ideas: out.ideas }, null, 1));
