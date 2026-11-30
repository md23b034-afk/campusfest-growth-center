import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDb, defaultOverlay, snapshot, timeseries, insights, query, whatIfMove, calculate, briefing } from '../src/lib/engine.js';

const raw = JSON.parse(fs.readFileSync(new URL('../public/attendee.json', import.meta.url)));
const db = buildDb(raw);
const clone = (o) => JSON.parse(JSON.stringify(o));
const ov0 = () => defaultOverlay(db);

// Reference values computed independently with pandas from the original xlsx.
const REF = {
  '2025-02-28': { identified: 1614, registered: 1114, confirmed: 899, cancelled: 76, waitlisted: 36, interested: 103, visitors: 0, spend: 135350, vis_goal: 1800, budget: 240000 },
  '2025-03-14': { identified: 2329, registered: 1506, confirmed: 1255, cancelled: 106, waitlisted: 48, interested: 97, visitors: 0, spend: 189575, vis_goal: 1800, budget: 240000 },
  '2025-03-31': { identified: 3320, registered: 2337, confirmed: 1962, cancelled: 154, waitlisted: 71, interested: 150, visitors: 0, spend: 248150, vis_goal: 2200, budget: 300000 },
  '2025-04-11': { identified: 3500, registered: 2800, confirmed: 2500, cancelled: 183, waitlisted: 88, interested: 29, visitors: 0, spend: 276500, vis_goal: 2200, budget: 300000 },
  '2025-04-12': { identified: 3580, registered: 2800, confirmed: 2500, cancelled: 183, waitlisted: 88, interested: 29, visitors: 1430, spend: 276500, vis_goal: 2200, budget: 300000 },
  '2025-04-20': { identified: 3625, registered: 2800, confirmed: 2500, cancelled: 183, waitlisted: 88, interested: 29, visitors: 2050, spend: 274000, vis_goal: 2200, budget: 300000 },
};

for (const [d, e] of Object.entries(REF)) {
  test(`snapshot ${d} matches the pandas reference`, () => {
    const s = snapshot(db, ov0(), d), t = s.totals;
    assert.equal(t.identified, e.identified); assert.equal(t.registered, e.registered);
    assert.equal(t.confirmed, e.confirmed); assert.equal(t.cancelled, e.cancelled);
    assert.equal(t.waitlisted, e.waitlisted); assert.equal(t.interested, e.interested);
    assert.equal(t.visitors, e.visitors); assert.equal(t.spend, e.spend);
    assert.equal(s.goals.visitors.goal, e.vis_goal); assert.equal(s.goals.budget, e.budget);
  });
}

test('per-campaign final numbers match the reference', () => {
  const s = snapshot(db, ov0(), '2025-04-20');
  const by = Object.fromEntries(s.campaigns.map((c) => [c.id, c]));
  const vis = { C01: 390, C04: 385, C02: 340, C05: 275, C06: 195, C03: 175, C07: 165 };
  const reg = { C02: 680, C01: 520, C04: 450, C03: 350, C05: 350, C06: 250, C07: 200 };
  const spend = { C01: 42000, C02: 93000, C03: 59000, C04: 31000, C05: 19000, C06: 14000, C07: 16000 };
  const opt = { C01: 18, C02: 117, C03: 43, C04: 16, C05: 14, C06: 11, C07: 10 };
  for (const id of Object.keys(vis)) {
    assert.equal(by[id].visitors, vis[id], id + ' visitors'); assert.equal(by[id].registered, reg[id], id + ' registered');
    assert.equal(by[id].spend, spend[id], id + ' spend'); assert.equal(by[id].opted_out, opt[id], id + ' opt-outs');
  }
  assert.equal(s.unattributed.visitors, 125);
  assert.equal(s.totals.visitors, 2050); // 1925 registered + 125 walk-ins
  assert.equal(s.totals.visitors_registered, 1925);
});

test('dataset rules: duplicates removed, non-external excluded, no leakage', () => {
  assert.deepEqual(db.dq.removed, { daily_marketing: 2, interactions: 0, registrations: 0, registration_history: 4, checkins: 20 });
  const s = snapshot(db, ov0(), '2025-04-20');
  assert.equal(s.exclusions.admitted_not_external.internal, 20);
  assert.equal(s.exclusions.admitted_not_external.staff, 10);
  assert.equal(s.exclusions.admitted_not_external.test, 10);
  assert.equal(s.exclusions.registrations_internal_excluded, 40);
  assert.equal(snapshot(db, ov0(), '2025-04-11').totals.visitors, 0);            // check-ins start 12 Apr
  assert.equal(snapshot(db, ov0(), '2025-04-11').exclusions.denied, 0);
  // targets switch exactly at 15 Mar 09:00
  assert.equal(snapshot(db, ov0(), '2025-03-14').target_version, 'Attendee launch plan');
  assert.equal(snapshot(db, ov0(), '2025-03-15').target_version, 'Attendee revised plan');
});

test('latest status as of a date: reconfirmation and cancellation follow history', () => {
  // E0001: interested 2 Mar, confirmed 3 Mar, cancelled 8 Mar, confirmed 15 Mar
  const q = (d) => query(db, ov0(), { table: 'registrations', as_of: d, filters: [{ field: 'person_id', value: 'E0001' }], group_by: ['status_as_of'] }).groups[0]?.status_as_of;
  assert.equal(q('2025-03-02'), 'interested'); assert.equal(q('2025-03-05'), 'confirmed');
  assert.equal(q('2025-03-10'), 'cancelled'); assert.equal(q('2025-03-20'), 'confirmed');
  assert.equal(q('2025-03-01'), undefined); // not registered yet
});

test('only confirmed people attended; show-up of confirmed is 77%', () => {
  const s = snapshot(db, ov0(), '2025-04-20');
  assert.equal(s.totals.visitors_confirmed, 1925);
  assert.ok(Math.abs(s.totals.show_up_confirmed - 0.77) < 1e-9);
});

test('time series is cumulative, monotonic where it should be, ends on the snapshot totals', () => {
  const ts = timeseries(db, ov0(), {});
  const last = ts[ts.length - 1]; const s = snapshot(db, ov0(), '2025-04-20');
  assert.equal(last.identified, s.totals.identified); assert.equal(last.registered, s.totals.registered);
  assert.equal(last.visitors, s.totals.visitors); assert.equal(last.confirmed, s.totals.confirmed); assert.equal(last.spend, s.totals.spend);
  for (let i = 1; i < ts.length; i++) { assert.ok(ts[i].identified >= ts[i - 1].identified); assert.ok(ts[i].registered >= ts[i - 1].registered); }
  const mid = ts.find((r) => r.date === '2025-03-31'); const sm = snapshot(db, ov0(), '2025-03-31');
  assert.equal(mid.identified, sm.totals.identified); assert.equal(mid.confirmed, sm.totals.confirmed); assert.equal(mid.spend, sm.totals.spend);
  const one = timeseries(db, ov0(), { campaign: 'C02' }); assert.equal(one[one.length - 1].registered, 680);
});

test('overlay edits change the numbers: spend, budget, targets', () => {
  const ov = ov0();
  ov.ledger.patches['AD-C02-0212'] = { spend: 100000 };
  const before = snapshot(db, ov0(), '2025-04-20').campaigns.find((c) => c.id === 'C02').spend;
  const after = snapshot(db, ov, '2025-04-20').campaigns.find((c) => c.id === 'C02');
  assert.ok(after.spend > before + 90000);
  ov.ledger.added.push({ id: 'MAN-1', campaign_id: 'C03', date: '2025-04-01', spend: 5000 });
  assert.equal(snapshot(db, ov, '2025-04-20').campaigns.find((c) => c.id === 'C03').spend, 64000);
  assert.equal(snapshot(db, ov, '2025-03-31').campaigns.find((c) => c.id === 'C03').spend, snapshot(db, ov0(), '2025-03-31').campaigns.find((c) => c.id === 'C03').spend); // added later date not visible earlier
  const ov2 = ov0(); ov2.targets[1].visitors_goal = 3000;
  assert.equal(snapshot(db, ov2, '2025-04-20').goals.visitors.goal, 3000);
  assert.equal(insights(snapshot(db, ov2, '2025-04-20'), ov2).find((i) => /goal/.test(i.title)).title, 'Visitor goal missed');
});

test('decision zones: paid social and creators are flagged at the end, referrals and organic scale', () => {
  const s = snapshot(db, ov0(), '2025-04-20'); const z = Object.fromEntries(s.campaigns.map((c) => [c.id, c.zone]));
  assert.equal(z.C03, 'stop');       // creators
  assert.equal(z.C02, 'stop');       // paid social
  assert.equal(z.C05, 'scale'); assert.equal(z.C06, 'scale');
  assert.equal(s.base.basis, 'cost_per_visitor');
  assert.equal(snapshot(db, ov0(), '2025-03-31').base.basis, 'cost_per_registered');
});

test('projection before the event is assumption-based and after the event equals actual', () => {
  const pre = snapshot(db, ov0(), '2025-03-31').projection;
  assert.equal(pre.phase, 'pre'); assert.ok(pre.visitors > 0); assert.match(pre.visitors_note, /Assumption/);
  assert.equal(snapshot(db, ov0(), '2025-04-20').projection.visitors, 2050);
});

test('query tool: grouped and filtered counts, with defaults and clear errors', () => {
  const a = query(db, ov0(), { table: 'checkins', as_of: '2025-04-20', metric: { agg: 'count_distinct', field: 'person_id' }, group_by: ['campaign'] });
  assert.equal(a.total, 2050); assert.equal(a.groups.find((g) => g.campaign === 'Campus Ambassadors').value, 390);
  const b = query(db, ov0(), { table: 'checkins', metric: { agg: 'count_distinct', field: 'person_id' }, raw: true, filters: [{ field: 'person_type', value: 'staff' }] });
  assert.equal(b.total, 10);
  const c = query(db, ov0(), { table: 'interactions', as_of: '2025-04-20', filters: [{ field: 'event_type', value: 'opted_out' }, { field: 'campaign', value: 'C02' }], metric: { agg: 'count_distinct', field: 'person_id' } });
  assert.equal(c.total, 117);
  const d = query(db, ov0(), { table: 'daily_marketing', metric: { agg: 'sum', field: 'spend' }, group_by: ['month'] });
  assert.equal(d.groups.reduce((t, g) => t + g.value, 0), 274000);
  assert.match(query(db, ov0(), { table: 'checkins', group_by: ['nope'] }).error, /Unknown group_by/);
  assert.match(query(db, ov0(), { table: 'sales' }).error, /Unknown table/);
});

test('what-if and calculator validate input', () => {
  const w = whatIfMove(db, ov0(), '2025-03-31', 'C03', 'C06', 3000);
  assert.equal(w.ok, true); assert.ok(w.assumptions.length >= 2);
  assert.equal(whatIfMove(db, ov0(), '2025-03-31', 'C03', 'C06', 9e9).ok, false);
  assert.equal(calculate('2800/3200').result, 0.875); assert.equal(calculate('require("fs")').ok, false);
});

test('briefing: prioritised actions follow the data at each date', () => {
  const b = briefing(snapshot(db, ov0(), '2025-03-31'), ov0());
  assert.match(b.headline, /2,337 people have registered/); assert.match(b.headline, /below the 2,200 goal/);
  assert.equal(b.actions[0].kind, 'stop'); assert.equal(b.actions[0].cid, 'C03'); assert.equal(b.actions[0].task.due, '2025-04-03');
  assert.ok(b.actions.some((a) => a.kind === 'pace')); assert.ok(b.actions.some((a) => a.kind === 'scale'));
  const e = briefing(snapshot(db, ov0(), '2025-04-20'), ov0());
  assert.match(e.headline, /2,050 verified external visitors/); assert.match(e.headline, /150 short/);
  assert.equal(e.actions.filter((a) => a.kind === 'stop').length, 2);
});
