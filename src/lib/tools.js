import { snapshot, timeseries, insights, query, whatIfMove, calculate, effectiveLedger, targetsAt, reserveOf, inr, num, QUERY_TABLES } from './engine.js';

export const SYSTEM_PROMPT = `You are the Growth Analyst inside the CampusFest 2025 attendee-growth command center (Challenge A: maximise people who actually attend). The event ran 12-13 April 2025. Source records cover 15 January to 20 April 2025. All data is synthetic.

HOW TO ANSWER
- Answer ONLY from tool results. Never use general knowledge for a number about this event. Call tools before answering anything about numbers, targets, budgets, campaigns, people or tasks.
- Use the "as of" date the user asks for. If they do not name one, use the dashboard date given in the context line. A date means the end of that day in India time. Say which date your numbers are for.
- Show evidence: name the campaign, the date and the numbers. Keep answers short and direct. Plain words, no em dashes.
- Keep evidence and assumptions apart. Projections, the show-up assumption, the marginal-cost factor and per-campaign budget caps are assumptions. Say so when you use them.
- If the data cannot answer, say so plainly and say what data would be needed. Do not guess.

DEFINITIONS (these follow the dataset's own rules)
- Identified external people: distinct external people in the People table (first_seen_at on or before the date). Internal, staff and test people are excluded.
- Registered: distinct external people with a registration. Confirmed, cancelled, waitlisted and interested use the LATEST status version on or before the date. Only confirmed people attended in this data.
- Actual attendance ("verified visitors"): distinct external people with a check-in that is admitted AND verified. Denied, pending, unverified and non-external check-ins do not count. Exact repeated IDs are import copies and were removed. Walk-ins (no registration, no campaign) count as visitors but belong to no campaign.
- Daily marketing numbers (impressions, clicks, reach, landing-page sessions, registration starts) are anonymous event counts. They are NOT people. Summed reach does not give unique people and does not prove attendance.
- Campaign attribution here = the campaign recorded as the person's first source (first-touch). Other attribution rules would give different results; say so if asked about last-touch or multi-touch.
- Spend is net posted INR (debits minus credits, negative = vendor credit). Per-campaign budget caps are NOT in the source: they are editable assumptions. The source has one total approved budget per target version.
- Targets are versioned: the plan "Attendee launch plan" applies from 15 Jan 09:00 and "Attendee revised plan" from 15 Mar 09:00.
- Zones: Scale, Keep, Change, Stop. Based on cost per registered person before the event and cost per verified visitor after it, relative to the portfolio average, plus secondary signals (conversion, confirmation, show-up, opt-out rate).

WHAT THE DATA CANNOT DO
- It cannot prove that a campaign CAUSED attendance (no control group, no incrementality). Association only.
- It has no ticket revenue, demographics, college names, sentiment, per-person cost, or anything after 20 April 2025. It does not contain the sponsor data in this app. People are identified by name and ID; names can repeat.
- Dates outside 15 Jan to 20 Apr 2025 are outside the covered history.

ACTIONS
- To suggest an action call propose_task, propose_budget_move or propose_campaign_status. These only create a proposal the user must confirm. Never say it has been done. Say it is proposed and waiting for confirmation.
- Use the zone, thresholds and numbers from tools to recommend scale, change or stop, and say what you would test.
- For arithmetic beyond reading a number, use the calculate tool.`;

const S = (description) => ({ type: 'STRING', description });
const N = (description) => ({ type: 'NUMBER', description });
const DATE = S('Date YYYY-MM-DD (end of that day, India time). Optional: defaults to the dashboard date.');
export const TOOL_DECLS = [
  { name: 'get_snapshot', description: 'Headline state as of a date: goals vs actual (identified people, registered people, verified visitors, spend), the active target version, pace to goal, projection, funnel totals, exclusions and cleaning counts. Call first for broad questions.', parameters: { type: 'OBJECT', properties: { as_of: DATE } } },
  { name: 'get_campaigns', description: 'Scorecard for all seven campaigns as of a date: spend, budget cap, identified, registered, confirmed, cancelled, visitors, conversion rates, show-up, opt-out rate, cost per identified/registered/visitor, zone (scale/keep/change/stop) and reasons.', parameters: { type: 'OBJECT', properties: { as_of: DATE } } },
  { name: 'get_timeseries', description: 'Cumulative series (identified, registered, confirmed, visitors, spend and the goals in force) sampled every step_days, optionally for one campaign.', parameters: { type: 'OBJECT', properties: { from: S('YYYY-MM-DD'), to: S('YYYY-MM-DD'), campaign_id: S('Campaign id such as C02'), step_days: N('Sampling step, default 7') } } },
  { name: 'compare_dates', description: 'Difference in headline numbers and per-campaign registered, visitors and spend between two dates.', parameters: { type: 'OBJECT', properties: { date_a: S('Earlier date YYYY-MM-DD'), date_b: S('Later date YYYY-MM-DD') }, required: ['date_a', 'date_b'] } },
  { name: 'query_data', description: `Flexible count/sum over the raw tables with de-duplication and the as-of cutoff applied automatically. Tables and fields: ${Object.entries(QUERY_TABLES).map(([t, f]) => `${t}(${f.join(', ')})`).join('; ')}. Extra group/filter fields: campaign (name or id), day, week, month. Defaults: people-based tables keep external people only; checkins keeps external+admitted+verified; set raw=true to remove those defaults. metric.agg is count, count_distinct, sum or avg. Use this for any question the other tools do not cover.`, parameters: { type: 'OBJECT', properties: { table: S('people, interactions, registrations, checkins or daily_marketing'), as_of: DATE, filters: { type: 'ARRAY', description: 'List of {field, op, value}. op: eq, neq, in, gte, lte, gt, lt, contains', items: { type: 'OBJECT', properties: { field: S('field name'), op: S('operator, default eq'), value: S('value') }, required: ['field', 'value'] } }, group_by: { type: 'ARRAY', description: 'Fields to group by', items: { type: 'STRING' } }, metric: { type: 'OBJECT', properties: { agg: S('count, count_distinct, sum, avg'), field: S('field for the aggregate') } }, raw: { type: 'BOOLEAN', description: 'Remove default external/admitted/verified filters' }, limit: N('Max groups to return') }, required: ['table'] } },
  { name: 'get_plan', description: 'Target versions, per-campaign budget caps and statuses, reserve (approved budget minus caps) and model settings currently saved by the team.', parameters: { type: 'OBJECT', properties: {} } },
  { name: 'list_tasks', description: 'All tasks with owner, due date, status and linked campaign.', parameters: { type: 'OBJECT', properties: { status: S('Optional: todo, doing or done') } } },
  { name: 'calculate', description: 'Evaluate an arithmetic expression exactly. Use for any calculation.', parameters: { type: 'OBJECT', properties: { expression: S('e.g. 2050/2200') }, required: ['expression'] } },
  { name: 'what_if_budget_move', description: 'Estimate the effect on registered people and visitors of moving budget between two campaigns as of a date. Lists its assumptions.', parameters: { type: 'OBJECT', properties: { as_of: DATE, from_campaign_id: S('Source campaign id'), to_campaign_id: S('Destination campaign id'), amount: N('Amount in rupees') }, required: ['from_campaign_id', 'to_campaign_id', 'amount'] } },
  { name: 'propose_task', description: 'Propose a task. Needs user confirmation. Nothing is saved until the user confirms.', parameters: { type: 'OBJECT', properties: { campaign_id: S('Linked campaign id'), title: S('Short action title'), owner: S('Owner name'), due: S('Due date YYYY-MM-DD') }, required: ['campaign_id', 'title', 'due'] } },
  { name: 'propose_budget_move', description: 'Propose moving budget cap between campaigns. Needs confirmation. Use from_campaign_id "reserve" to draw on the unallocated reserve.', parameters: { type: 'OBJECT', properties: { from_campaign_id: S('Source campaign id or "reserve"'), to_campaign_id: S('Destination campaign id'), amount: N('Amount in rupees'), reason: S('One line using data') }, required: ['from_campaign_id', 'to_campaign_id', 'amount', 'reason'] } },
  { name: 'propose_campaign_status', description: 'Propose pausing, stopping or reactivating a campaign. Needs confirmation.', parameters: { type: 'OBJECT', properties: { campaign_id: S('Campaign id'), status: S('active, paused or stopped'), reason: S('One line using data') }, required: ['campaign_id', 'status', 'reason'] } },
];

const r1 = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const r3 = (v) => (v === null || v === undefined ? null : Math.round(v * 1000) / 1000);
const cleanCamp = (c) => ({ id: c.id, name: c.name, channel: c.channel, owner: c.owner, status: c.status, zone: c.zone, zone_reasons: c.reasons, spend: c.spend, budget_cap: c.budget, budget_left: c.budget_left,
  identified: c.identified, registered: c.registered, confirmed: c.confirmed, cancelled: c.cancelled, waitlisted: c.waitlisted, visitors: c.visitors,
  conv_identified_to_registered: r3(c.conv_identified_to_registered), confirm_rate: r3(c.confirm_rate), cancel_rate: r3(c.cancel_rate), show_up_registered: r3(c.show_up_registered), opt_out_rate: r3(c.opt_out_rate),
  cost_per_identified: r1(c.cost_per_identified), cost_per_registered: r1(c.cost_per_registered), cost_per_visitor: r1(c.cost_per_visitor),
  ratio_to_portfolio: r3(c.ratio), share_of_spend: r3(c.share_spend), share_of_visitors: r3(c.share_visitors),
  anonymous_counts_not_people: { impressions: c.impressions, clicks: c.clicks, reach_summed: c.reach_sum, landing_sessions: c.sessions, form_starts: c.form_starts } });

export function runTool(name, args, ctx) {
  const { db, ov, asOf, proposals } = ctx;
  args = args || {};
  const d = args.as_of || asOf;
  if (d && (d < db.event.history_start || d > db.event.history_end) && ['get_snapshot', 'get_campaigns', 'what_if_budget_move', 'query_data'].includes(name))
    return { error: `${d} is outside the covered history (${db.event.history_start} to ${db.event.history_end}).` };
  switch (name) {
    case 'get_snapshot': {
      const s = snapshot(db, ov, d); const t = s.totals;
      return { as_of: s.as_of, phase: s.phase, target_version: s.target_version, goals: s.goals, projection: s.projection, pace_note: 'Expected = goal x share of time elapsed from 15 Jan to the event start (straight-line assumption).',
        totals: { identified: t.identified, engaged: t.engaged, registered: t.registered, confirmed: t.confirmed, cancelled: t.cancelled, waitlisted: t.waitlisted, interested: t.interested, verified_visitors: t.visitors, visitors_by_day: t.visitors_day, spend: t.spend,
          conv_identified_to_registered: r3(t.conv_identified_to_registered), confirm_rate: r3(t.confirm_rate), show_up_registered: r3(t.show_up_registered), show_up_confirmed: r3(t.show_up_confirmed), cost_per_registered: r1(t.cost_per_registered), cost_per_visitor: r1(t.cost_per_visitor), opt_out_rate: r3(t.opt_out_rate) },
        unattributed_walk_in_visitors: s.unattributed.visitors, exclusions: s.exclusions, rows_removed_as_import_copies: s.dq, insights: insights(s, ov).map((i) => ({ severity: i.sev, title: i.title, detail: i.detail })) };
    }
    case 'get_campaigns': { const s = snapshot(db, ov, d); return { as_of: s.as_of, phase: s.phase, decision_basis: s.base.basis_label, portfolio_average: r1(s.base.metric), campaigns: s.campaigns.map(cleanCamp) }; }
    case 'get_timeseries': {
      const step = Math.max(1, num(args.step_days) || 7);
      const ts = timeseries(db, ov, { from: args.from, to: args.to, campaign: args.campaign_id || null });
      const pts = ts.filter((_, i) => i % step === 0 || i === ts.length - 1);
      return { campaign: args.campaign_id || 'all', step_days: step, points: pts };
    }
    case 'compare_dates': {
      const a = snapshot(db, ov, args.date_a), b = snapshot(db, ov, args.date_b);
      const k = ['identified', 'registered', 'confirmed', 'visitors', 'spend'];
      return { date_a: args.date_a, date_b: args.date_b, totals: Object.fromEntries(k.map((x) => [x, { a: a.totals[x], b: b.totals[x], change: b.totals[x] - a.totals[x] }])),
        campaigns: b.campaigns.map((c, i) => ({ id: c.id, name: c.name, registered: { a: a.campaigns[i].registered, b: c.registered }, visitors: { a: a.campaigns[i].visitors, b: c.visitors }, spend: { a: a.campaigns[i].spend, b: c.spend } })), target_version: { a: a.target_version, b: b.target_version } };
    }
    case 'query_data': return query(db, ov, { ...args, as_of: d });
    case 'get_plan': return { targets: ov.targets, budget_caps: ov.budgets, statuses: ov.status, reserve: reserveOf(ov), settings: ov.settings, note: 'Per-campaign budget caps are assumptions; the source only has one total budget per target version.' };
    case 'list_tasks': return { tasks: (ov.tasks || []).filter((t) => !args.status || t.status === args.status), dashboard_date: asOf };
    case 'calculate': return calculate(args.expression);
    case 'what_if_budget_move': return whatIfMove(db, ov, d, args.from_campaign_id, args.to_campaign_id, args.amount);
    case 'propose_task': {
      const c = db.campById.get(args.campaign_id); if (!c) return { error: `No campaign ${args.campaign_id}.` };
      const p = { type: 'create_task', campaign_id: c.id, campaign_name: c.name, title: String(args.title).slice(0, 160), owner: args.owner || c.owner, due: /^\d{4}-\d{2}-\d{2}$/.test(args.due || '') ? args.due : asOf };
      proposals.push(p); return { status: 'proposed_waiting_for_user_confirmation', proposal: p };
    }
    case 'propose_budget_move': {
      const to = db.campById.get(args.to_campaign_id); const fromReserve = args.from_campaign_id === 'reserve'; const from = db.campById.get(args.from_campaign_id);
      if (!to || (!fromReserve && !from)) return { error: 'Unknown campaign id.' };
      const amount = num(args.amount); if (amount <= 0) return { error: 'Amount must be positive.' };
      if (fromReserve && amount > reserveOf(ov)) return { error: `Reserve is only ${inr(reserveOf(ov))}.` };
      if (!fromReserve) { const s = snapshot(db, ov, asOf).campaigns.find((c) => c.id === from.id); if (amount > s.budget_left) return { error: `${from.name} has only ${inr(s.budget_left)} left under its cap as of ${asOf}.` }; }
      const p = { type: 'move_budget', from_campaign_id: fromReserve ? 'reserve' : from.id, from_name: fromReserve ? 'Reserve' : from.name, to_campaign_id: to.id, to_name: to.name, amount, reason: String(args.reason || '').slice(0, 200) };
      proposals.push(p); return { status: 'proposed_waiting_for_user_confirmation', proposal: p };
    }
    case 'propose_campaign_status': {
      const c = db.campById.get(args.campaign_id); if (!c) return { error: `No campaign ${args.campaign_id}.` };
      if (!['active', 'paused', 'stopped'].includes(args.status)) return { error: 'status must be active, paused or stopped.' };
      const p = { type: 'set_status', campaign_id: c.id, campaign_name: c.name, status: args.status, reason: String(args.reason || '').slice(0, 200) };
      proposals.push(p); return { status: 'proposed_waiting_for_user_confirmation', proposal: p };
    }
    default: return { error: `Unknown tool ${name}` };
  }
}

// Apply a confirmed proposal to an overlay. Re-validates against the current data.
export function applyProposal(db, ov, asOf, p, makeId = () => 't' + Math.random().toString(36).slice(2, 8)) {
  const o = JSON.parse(JSON.stringify(ov));
  if (p.type === 'create_task') { o.tasks.push({ id: makeId(), campaign_id: p.campaign_id, title: p.title, owner: p.owner, due: p.due, status: 'todo', source: 'ai' }); return { overlay: o, changed: ['tasks'] }; }
  if (p.type === 'set_status') { o.status[p.campaign_id] = p.status; return { overlay: o, changed: ['status'] }; }
  if (p.type === 'move_budget') {
    const amt = num(p.amount);
    if (p.from_campaign_id === 'reserve') { if (amt > reserveOf(o)) return { error: `Reserve is now only ${inr(reserveOf(o))}.` }; }
    else {
      const s = snapshot(db, o, asOf).campaigns.find((c) => c.id === p.from_campaign_id);
      if (!s || amt > s.budget_left) return { error: `${s?.name || 'Source campaign'} no longer has enough left under its cap as of ${asOf}.` };
      o.budgets[p.from_campaign_id] -= amt;
    }
    o.budgets[p.to_campaign_id] += amt;
    return { overlay: o, changed: ['budgets'] };
  }
  return { error: 'Unknown proposal type.' };
}
export { effectiveLedger, targetsAt };
