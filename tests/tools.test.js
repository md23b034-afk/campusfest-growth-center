import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildDb, defaultOverlay, snapshot, reserveOf } from '../src/lib/engine.js';
import { runTool, applyProposal } from '../src/lib/tools.js';
import { chatLoop } from '../api/chat.js';

const db = buildDb(JSON.parse(fs.readFileSync(new URL('../public/attendee.json', import.meta.url))));
const mk = (asOf = '2025-03-31', ov = defaultOverlay(db)) => ({ db, ov, asOf, proposals: [] });

test('tools: snapshot, campaigns, plan return grounded numbers', () => {
  const s = runTool('get_snapshot', { as_of: '2025-04-20' }, mk());
  assert.equal(s.totals.verified_visitors, 2050); assert.equal(s.goals.visitors.goal, 2200); assert.equal(s.goals.visitors.gap, 150);
  const c = runTool('get_campaigns', {}, mk('2025-04-20'));
  assert.equal(c.campaigns.find((x) => x.id === 'C02').zone, 'stop');
  assert.equal(c.campaigns.find((x) => x.id === 'C02').opt_out_rate, 0.26);
  assert.equal(runTool('get_plan', {}, mk()).reserve, 26000);
});

test('tools: dates outside the history are refused, not guessed', () => {
  assert.match(runTool('get_snapshot', { as_of: '2025-06-01' }, mk()).error, /outside the covered history/);
  assert.match(runTool('get_snapshot', { as_of: '2024-12-01' }, mk()).error, /outside/);
});

test('tools: compare_dates and timeseries', () => {
  const c = runTool('compare_dates', { date_a: '2025-03-14', date_b: '2025-03-31' }, mk());
  assert.equal(c.totals.registered.a, 1506); assert.equal(c.totals.registered.b, 2337); assert.equal(c.totals.registered.change, 831);
  assert.deepEqual(c.target_version, { a: 'Attendee launch plan', b: 'Attendee revised plan' });
  const t = runTool('get_timeseries', { campaign_id: 'C02', step_days: 14 }, mk());
  assert.equal(t.points.at(-1).registered, 680);
});

test('tools: proposals are not applied; confirming re-validates and changes the overlay', () => {
  const ctx = mk(); const ov = ctx.ov;
  const r = runTool('propose_budget_move', { from_campaign_id: 'C03', to_campaign_id: 'C05', amount: 3000, reason: 'creators cost 1.8x average' }, ctx);
  assert.equal(r.status, 'proposed_waiting_for_user_confirmation');
  assert.equal(ov.budgets.C03, 59000);                                   // untouched
  const ap = applyProposal(db, ov, '2025-03-31', ctx.proposals[0]);
  assert.equal(ap.overlay.budgets.C03, 56000); assert.equal(ap.overlay.budgets.C05, 22000);
  assert.equal(snapshot(db, ap.overlay, '2025-03-31').campaigns.find((c) => c.id === 'C03').budget_left, 1100);
  // too much: more than left under the cap
  assert.match(runTool('propose_budget_move', { from_campaign_id: 'C03', to_campaign_id: 'C05', amount: 20000, reason: 'x' }, ctx).error, /left under its cap/);
  // reserve
  assert.equal(runTool('propose_budget_move', { from_campaign_id: 'reserve', to_campaign_id: 'C05', amount: 26000, reason: 'x' }, ctx).status, 'proposed_waiting_for_user_confirmation');
  assert.match(runTool('propose_budget_move', { from_campaign_id: 'reserve', to_campaign_id: 'C05', amount: 26001, reason: 'x' }, ctx).error, /Reserve is only/);
  const t = applyProposal(db, ov, '2025-03-31', { type: 'create_task', campaign_id: 'C03', title: 'x', owner: 'Me', due: '2025-04-01' });
  assert.equal(t.overlay.tasks.length, ov.tasks.length + 1); assert.equal(t.overlay.tasks.at(-1).source, 'ai');
  assert.equal(applyProposal(db, ov, '2025-03-31', { type: 'set_status', campaign_id: 'C03', status: 'paused' }).overlay.status.C03, 'paused');
  assert.equal(reserveOf(ap.overlay), 26000);
});

test('tools: changed data flows to tool answers', () => {
  const ov = defaultOverlay(db); ov.targets[1].visitors_goal = 1900;
  assert.equal(runTool('get_snapshot', { as_of: '2025-04-20' }, mk('2025-04-20', ov)).goals.visitors.goal, 1900);
  assert.equal(runTool('get_snapshot', { as_of: '2025-04-20' }, mk('2025-04-20', ov)).insights.find((i) => /goal/.test(i.title)).title, 'Visitor goal met');
});

test('chat loop: stubbed Gemini calls tools in sequence and returns a proposal; key is sent as a header', async () => {
  let call = 0; let sawHeader = false; let sawSystemDate = false;
  const fetchImpl = async (url, opts) => {
    call++; sawHeader ||= opts.headers['x-goog-api-key'] === 'K'; const body = JSON.parse(opts.body); sawSystemDate ||= /set to 2025-03-31/.test(body.systemInstruction.parts[0].text);
    assert.ok(!url.includes('key='));
    if (call === 1) return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ functionCall: { name: 'get_campaigns', args: {} } }] } }] }) };
    if (call === 2) { const fr = body.contents.at(-1).parts[0].functionResponse.response.result; const z = fr.campaigns.find((c) => c.zone === 'stop'); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ functionCall: { name: 'propose_campaign_status', args: { campaign_id: z.id, status: 'paused', reason: `ratio ${z.ratio_to_portfolio}` } } }] } }] }) }; }
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Pause creators. Proposed.' }] } }] }) };
  };
  const out = await chatLoop({ messages: [{ role: 'user', content: 'what should I stop?' }], overlay: defaultOverlay(db), asOf: '2025-03-31', db, key: 'K', model: 'm', fetchImpl });
  assert.equal(out.trace.map((t) => t.tool).join(','), 'get_campaigns,propose_campaign_status');
  assert.equal(out.proposals[0].campaign_id, 'C03'); assert.ok(sawHeader && sawSystemDate); assert.match(out.reply, /Proposed/);
});

test('chat loop: falls back to another model when the first is unavailable, and retries once on 429', async () => {
  const seen = []; let n429 = 0;
  const fetchImpl = async (url) => {
    seen.push(url.match(/models\/([^:]+):/)[1]);
    if (seen.at(-1) === 'bad-model') return { ok: false, status: 404, text: async () => 'models/bad-model is not found for API version' };
    if (!n429++) return { ok: false, status: 429, text: async () => 'slow down' };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) };
  };
  const out = await chatLoop({ messages: [{ role: 'user', content: 'hi' }], overlay: defaultOverlay(db), asOf: '2025-03-31', db, key: 'K', model: 'bad-model', fetchImpl, sleep: async () => {} });
  assert.deepEqual(seen, ['bad-model', 'gemini-2.5-flash', 'gemini-2.5-flash']); assert.equal(out.model, 'gemini-2.5-flash'); assert.equal(out.reply, 'ok');
});

test('chat loop: API errors surface instead of faking an answer', async () => {
  await assert.rejects(chatLoop({ messages: [{ role: 'user', content: 'hi' }], overlay: defaultOverlay(db), asOf: '2025-03-31', db, key: 'K', model: 'm', fetchImpl: async () => ({ ok: false, status: 403, text: async () => 'forbidden' }) }), /Gemini API error 403/);
});

test('server loader reads the dataset file the same way Vercel does', async () => {
  const { getDb } = await import('../src/lib/server-db.js');
  const d = getDb();
  assert.equal(d.campaigns.length, 7); assert.equal(d.checkins.length, 3370); // 3,390 raw rows minus 20 import copies
  assert.equal(getDb(), d);                                                  // cached
});
