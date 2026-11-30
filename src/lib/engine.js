// CampusFest 2025 attendee-acquisition engine.
// Pure functions: db (built once from the raw dataset) + overlay (the team's edits) + asOf date -> numbers.
// The dashboard, the insights and the AI tools all call this file, so they cannot disagree.
//
// Rules taken from the dataset's Read me:
//  - A selected date means the END of that day, Asia/Kolkata. Timestamps are IST, so we compare ISO strings.
//  - Exact repeated IDs are import copies: count once (daily activity_id, history_id, check-in event_id).
//  - For any date use the LATEST eligible registration-status version per registration_id.
//  - Nothing after the selected end of day may appear in the snapshot (no leakage).
//  - Actual attendance = check-in result "admitted" AND verification "verified" AND person_type "external", distinct person.
//  - Daily marketing counts are anonymous events. They are never summed into "people".

export const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
export const inr = (v) => (v === null || v === undefined || Number.isNaN(v) ? 'n/a' : `₹${Math.round(v).toLocaleString('en-IN')}`);
const eod = (d) => `${d}T23:59:59`;
const dayOf = (iso) => iso.slice(0, 10);
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
const weekStart = (d) => { const t = new Date(d + 'T00:00:00Z'); const k = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - k); return t.toISOString().slice(0, 10); };
const safeDiv = (a, b) => (b > 0 ? a / b : null);
export const NONE = 'NONE'; // unattributed (walk-ins)

// ------------------------------------------------------------------ build
export function buildDb(raw) {
  const dec = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])));
  const dq = { removed: {} };
  const dedupe = (rows, key, name) => {
    const seen = new Set(); const out = [];
    for (const r of rows) { if (seen.has(r[key])) continue; seen.add(r[key]); out.push(r); }
    dq.removed[name] = rows.length - out.length;
    return out;
  };
  const people = dec(raw.people);
  const ptype = new Map(people.map((p) => [p.person_id, p.person_type]));
  const first = new Map(people.map((p) => [p.person_id, p.first_campaign_id]));
  const db = {
    event: raw.event,
    targets: raw.targets,
    campaigns: raw.campaigns,
    campById: new Map(raw.campaigns.map((c) => [c.id, c])),
    daily: dedupe(dec(raw.daily), 'activity_id', 'daily_marketing'),
    people, ptype, first,
    interactions: dedupe(dec(raw.interactions), 'interaction_id', 'interactions').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
    registrations: dedupe(dec(raw.registrations), 'registration_id', 'registrations'),
    history: dedupe(dec(raw.history), 'history_id', 'registration_history').sort((a, b) => a.effective_at.localeCompare(b.effective_at)),
    checkins: dedupe(dec(raw.checkins), 'event_id', 'checkins').sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
  };
  db.regInfo = new Map(db.registrations.map((r) => [r.registration_id, r]));
  db.dq = dq;
  db.owners = [...new Map(raw.campaigns.map((c) => [c.owner_id, c.owner])).values()];
  return db;
}

export function defaultOverlay(db) {
  const spend = {}; for (const r of db.daily) spend[r.campaign_id] = (spend[r.campaign_id] || 0) + num(r.marketing_spend_inr);
  // ASSUMPTION: the source has a total approved budget only, not per-campaign budgets.
  // Each campaign cap starts at its actual spend rounded up to INR 1,000; the remainder of the total is an unallocated reserve.
  const budgets = {};
  for (const id of db.campaigns.map((c) => c.id)) budgets[id] = Math.ceil((spend[id] || 0) / 1000) * 1000;
  const ids = db.campaigns.map((c) => c.id);
  return {
    targets: JSON.parse(JSON.stringify(db.targets)),
    budgets,
    status: Object.fromEntries(ids.map((id) => [id, 'active'])),
    ledger: { patches: {}, added: [], deleted: [] },
    settings: { show_up: 0.75, scale_ratio: 0.7, stop_ratio: 1.5, optout_flag: 0.2, relative_flag: 0.85, marginal_factor: 1.3 },
    tasks: [
      { id: 't1', campaign_id: 'C02', title: 'Review Paid Social spend: cost per registered person is 40% above the portfolio average', owner: 'Arjun Verma', due: '2025-03-31', status: 'doing', source: 'manual' },
      { id: 't2', campaign_id: 'C03', title: 'Audit creator content: high opt-out and low show-up', owner: 'Nisha Rao', due: '2025-04-02', status: 'todo', source: 'manual' },
      { id: 't3', campaign_id: 'C05', title: 'Add a referral reward to scale Student Referrals', owner: 'Dev Malhotra', due: '2025-04-04', status: 'todo', source: 'manual' },
      { id: 't4', campaign_id: 'C04', title: 'Ask club organisers to confirm group attendance by 8 April', owner: 'Meera Iyer', due: '2025-04-08', status: 'todo', source: 'manual' },
    ],
  };
}

// effective ledger (source rows + overlay patches/additions/deletions)
function ledger(db, ov) {
  const L = ov.ledger || { patches: {}, added: [], deleted: [] };
  const del = new Set(L.deleted || []);
  const rows = [];
  for (const r of db.daily) {
    if (del.has(r.activity_id)) continue;
    const p = (L.patches || {})[r.activity_id] || {};
    rows.push({ id: r.activity_id, campaign_id: r.campaign_id, date: r.activity_date, impressions: num(p.impressions ?? r.impressions), clicks: num(p.clicks ?? r.clicks), reach: num(p.reach ?? r.reported_reach), sessions: num(p.sessions ?? r.landing_page_sessions), starts: num(p.starts ?? r.registration_starts), spend: num(p.spend ?? r.marketing_spend_inr), edited: !!(L.patches || {})[r.activity_id] });
  }
  for (const a of L.added || []) if (!del.has(a.id)) rows.push({ id: a.id, campaign_id: a.campaign_id, date: a.date, impressions: num(a.impressions), clicks: num(a.clicks), reach: num(a.reach), sessions: num(a.sessions), starts: num(a.starts), spend: num(a.spend), added: true });
  return rows;
}
export const effectiveLedger = ledger;

export const reserveOf = (ov) => { const ts = [...(ov.targets || [])].sort((a, b) => a.effective_at.localeCompare(b.effective_at)); const tot = ts.length ? ts[ts.length - 1].budget : 0; return tot - Object.values(ov.budgets || {}).reduce((a, b) => a + num(b), 0); };

export function targetsAt(ov, cut) {
  const ts = (ov.targets || []).filter((t) => t.effective_at <= cut).sort((a, b) => a.effective_at.localeCompare(b.effective_at));
  return ts.length ? ts[ts.length - 1] : null;
}

// ------------------------------------------------------------------ snapshot
export function snapshot(db, ov, asOf) {
  const cut = eod(asOf);
  const evStartDay = dayOf(db.event.starts_at), evEndDay = dayOf(db.event.ends_at);
  const phase = asOf < evStartDay ? 'pre' : asOf <= evEndDay ? 'during' : 'post';
  const ext = (id) => db.ptype.get(id) === 'external';
  const ids = [...db.campaigns.map((c) => c.id), NONE];
  const mk = () => ({ identified: new Set(), engaged: new Set(), emailed: new Set(), optedOut: new Set(), registered: new Set(), confirmed: new Set(), cancelled: new Set(), waitlisted: new Set(), interested: new Set(), visitors: new Set(), visitorsReg: new Set(), visitorsConfirmed: new Set(), emailsSent: 0, emailsOpened: 0, emailsClicked: 0, visitDay: {} });
  const A = Object.fromEntries(ids.map((i) => [i, mk()])); const ALL = mk();
  const cOf = (c) => c || NONE;

  for (const p of db.people) if (p.person_type === 'external' && p.first_seen_at <= cut) { A[cOf(p.first_campaign_id)].identified.add(p.person_id); ALL.identified.add(p.person_id); }
  const evCount = {};
  for (const x of db.interactions) {
    if (x.occurred_at > cut) break;
    if (!ext(x.person_id)) continue;
    const a = A[cOf(x.campaign_id)];
    evCount[x.event_type] = (evCount[x.event_type] || 0) + 1;
    a.engaged.add(x.person_id); ALL.engaged.add(x.person_id);
    if (x.event_type === 'nurture_email_sent') { a.emailsSent++; ALL.emailsSent++; a.emailed.add(x.person_id); ALL.emailed.add(x.person_id); }
    else if (x.event_type === 'nurture_email_opened') { a.emailsOpened++; ALL.emailsOpened++; }
    else if (x.event_type === 'nurture_email_clicked') { a.emailsClicked++; ALL.emailsClicked++; }
    else if (x.event_type === 'opted_out') { a.optedOut.add(x.person_id); ALL.optedOut.add(x.person_id); }
  }
  let regRows = 0;
  for (const r of db.registrations) if (r.registered_at <= cut && ext(r.person_id)) { A[cOf(r.campaign_id)].registered.add(r.person_id); ALL.registered.add(r.person_id); regRows++; }
  const latest = new Map();
  for (const h of db.history) { if (h.effective_at > cut) break; latest.set(h.registration_id, h); }
  const confirmedPeople = new Set();
  for (const h of latest.values()) {
    if (!ext(h.person_id)) continue;
    const reg = db.regInfo.get(h.registration_id);
    if (!reg || reg.registered_at > cut) continue;
    const a = A[cOf(reg.campaign_id)];
    a[h.status]?.add(h.person_id); ALL[h.status]?.add(h.person_id);
    if (h.status === 'confirmed') confirmedPeople.add(h.person_id);
  }
  const excl = { admitted_not_external: {}, denied: 0, pending_or_unverified: 0, manual_admissions: 0, scanner_admissions: 0 };
  for (const c of db.checkins) {
    if (c.occurred_at > cut) break;
    const t = db.ptype.get(c.person_id);
    if (c.result === 'denied') { excl.denied++; continue; }
    if (c.result !== 'admitted' || c.verification !== 'verified') { excl.pending_or_unverified++; continue; }
    if (t !== 'external') { excl.admitted_not_external[t] = (excl.admitted_not_external[t] || 0) + 1; continue; }
    if (c.source === 'manual') excl.manual_admissions++; else excl.scanner_admissions++;
    const camp = cOf(c.campaign_id || db.first.get(c.person_id));
    const a = A[camp]; const d = dayOf(c.occurred_at);
    a.visitors.add(c.person_id); ALL.visitors.add(c.person_id);
    (a.visitDay[d] ||= new Set()).add(c.person_id); (ALL.visitDay[d] ||= new Set()).add(c.person_id);
    if (c.registration_id) { a.visitorsReg.add(c.person_id); ALL.visitorsReg.add(c.person_id); }
    if (confirmedPeople.has(c.person_id)) { a.visitorsConfirmed.add(c.person_id); ALL.visitorsConfirmed.add(c.person_id); }
  }
  const led = ledger(db, ov).filter((r) => r.date <= asOf);
  const S = Object.fromEntries(ids.map((i) => [i, { spend: 0, impressions: 0, clicks: 0, reach: 0, sessions: 0, starts: 0 }]));
  for (const r of led) { const s = S[cOf(r.campaign_id)]; if (!s) continue; s.spend += r.spend; s.impressions += r.impressions; s.clicks += r.clicks; s.reach += r.reach; s.sessions += r.sessions; s.starts += r.starts; }
  const sumS = (k) => Object.values(S).reduce((t, s) => t + s[k], 0);

  const metrics = (a, s, extra = {}) => {
    const n = (k) => a[k].size;
    const m = {
      spend: s.spend, impressions: s.impressions, clicks: s.clicks, reach_sum: s.reach, sessions: s.sessions, form_starts: s.starts,
      identified: n('identified'), engaged: n('engaged'), registered: n('registered'), confirmed: n('confirmed'), cancelled: n('cancelled'), waitlisted: n('waitlisted'), interested: n('interested'),
      visitors: n('visitors'), visitors_registered: n('visitorsReg'), visitors_confirmed: n('visitorsConfirmed'),
      emailed: n('emailed'), opted_out: n('optedOut'), emails_sent: a.emailsSent, emails_opened: a.emailsOpened, emails_clicked: a.emailsClicked,
      ...extra,
    };
    m.ctr = safeDiv(m.clicks, m.impressions);
    m.conv_identified_to_registered = safeDiv(m.registered, m.identified);
    m.confirm_rate = safeDiv(m.confirmed, m.registered);
    m.cancel_rate = safeDiv(m.cancelled, m.registered);
    m.show_up_registered = safeDiv(m.visitors_registered, m.registered);
    m.show_up_confirmed = safeDiv(m.visitors_confirmed, m.confirmed);
    m.opt_out_rate = safeDiv(m.opted_out, m.emailed);
    m.open_rate = safeDiv(m.emails_opened, m.emails_sent);
    m.cost_per_identified = safeDiv(m.spend, m.identified);
    m.cost_per_registered = safeDiv(m.spend, m.registered);
    m.cost_per_confirmed = safeDiv(m.spend, m.confirmed);
    m.cost_per_visitor = safeDiv(m.spend, m.visitors);
    return m;
  };
  const T = targetsAt(ov, cut);
  const totals = metrics(ALL, { spend: sumS('spend'), impressions: sumS('impressions'), clicks: sumS('clicks'), reach: sumS('reach'), sessions: sumS('sessions'), starts: sumS('starts') });
  totals.visitors_day = Object.fromEntries(Object.entries(ALL.visitDay).map(([d, s]) => [d, s.size]));

  // portfolio baselines for decisions, attributable campaigns only (walk-ins have no spend)
  const attrib = db.campaigns.map((c) => c.id);
  const attVis = attrib.reduce((t, id) => t + A[id].visitors.size, 0);
  const attReg = attrib.reduce((t, id) => t + A[id].registered.size, 0);
  const attIdent = attrib.reduce((t, id) => t + A[id].identified.size, 0);
  const attConf = attrib.reduce((t, id) => t + A[id].confirmed.size, 0);
  const attSpend = attrib.reduce((t, id) => t + S[id].spend, 0);
  const basis = phase === 'post' ? 'cost_per_visitor' : 'cost_per_registered';
  const base = {
    basis, basis_label: phase === 'post' ? 'cost per verified visitor' : 'cost per registered person',
    metric: phase === 'post' ? safeDiv(attSpend, attVis) : safeDiv(attSpend, attReg),
    conv: safeDiv(attReg, attIdent), confirm: safeDiv(attConf, attReg),
    show_up: safeDiv(attrib.reduce((t, id) => t + A[id].visitorsReg.size, 0), attReg),
  };
  const st = ov.settings || {};
  const campaigns = db.campaigns.map((c) => {
    const m = metrics(A[c.id], S[c.id]);
    const budget = num((ov.budgets || {})[c.id]);
    const status = (ov.status || {})[c.id] || 'active';
    const val = m[basis];
    const ratio = val !== null && base.metric ? val / base.metric : null;
    const reasons = [];
    let zone = 'nodata';
    if (ratio !== null) {
      const relFlag = num(st.relative_flag) || 0.85;
      if (m.conv_identified_to_registered !== null && base.conv && m.conv_identified_to_registered < relFlag * base.conv) reasons.push(`registration conversion ${(m.conv_identified_to_registered * 100).toFixed(0)}% vs portfolio ${(base.conv * 100).toFixed(0)}%`);
      if (phase === 'post' && m.show_up_registered !== null && base.show_up && m.show_up_registered < relFlag * base.show_up) reasons.push(`show-up ${(m.show_up_registered * 100).toFixed(0)}% vs portfolio ${(base.show_up * 100).toFixed(0)}%`);
      if (phase !== 'post' && m.confirm_rate !== null && base.confirm && m.confirm_rate < relFlag * base.confirm) reasons.push(`confirmation ${(m.confirm_rate * 100).toFixed(0)}% vs portfolio ${(base.confirm * 100).toFixed(0)}%`);
      if (m.opt_out_rate !== null && m.opt_out_rate > num(st.optout_flag || 0.2)) reasons.push(`${(m.opt_out_rate * 100).toFixed(0)}% of emailed people opted out`);
      if (ratio >= num(st.stop_ratio || 1.5)) zone = 'stop';
      else if (ratio <= num(st.scale_ratio || 0.85) && reasons.length === 0) zone = 'scale';
      else if (reasons.length || ratio > 1.15) zone = 'change';
      else zone = 'keep';
    }
    return { id: c.id, name: c.name, channel: c.channel, owner: c.owner, owner_id: c.owner_id, status, budget, budget_used: budget > 0 ? m.spend / budget : null, budget_left: budget - m.spend,
      zone, ratio, reasons, ...m,
      share_spend: safeDiv(m.spend, totals.spend), share_visitors: safeDiv(m.visitors, totals.visitors), share_registered: safeDiv(m.registered, totals.registered) };
  });
  const unattr = metrics(A[NONE], S[NONE]);

  // goals and pace
  const hs = db.event.history_start;
  const frac = Math.min(1, Math.max(0, safeDiv(diffDays(hs, asOf), diffDays(hs, evStartDay)) ?? 0));
  const daysLeft = Math.max(0, diffDays(asOf, evStartDay));
  const win = addDays(asOf, -14) + 'T23:59:59';
  const recent = (k) => { // distinct new people in the last 14 days
    if (k === 'identified') return db.people.filter((p) => p.person_type === 'external' && p.first_seen_at > win && p.first_seen_at <= cut).length;
    return db.registrations.filter((r) => ext(r.person_id) && r.registered_at > win && r.registered_at <= cut).length;
  };
  const goalOf = (key, actual, goal) => {
    const g = { goal, actual, expected: goal ? goal * frac : null, pct_of_goal: goal ? actual / goal : null };
    g.pace = g.expected ? actual / g.expected : null;
    return g;
  };
  const goals = T ? {
    version: T.version, effective_at: T.effective_at, budget: T.budget,
    identified: goalOf('identified', totals.identified, T.identified_goal),
    registered: goalOf('registered', totals.registered, T.registration_goal),
    visitors: { goal: T.visitors_goal, actual: totals.visitors, pct_of_goal: T.visitors_goal ? totals.visitors / T.visitors_goal : null, gap: T.visitors_goal - totals.visitors },
    spend: { budget: T.budget, spent: totals.spend, pct: T.budget ? totals.spend / T.budget : null, expected_pct: frac },
  } : null;
  // projection
  const projection = { phase, days_to_event: daysLeft, show_up_assumption: num(st.show_up) || 0.75 };
  if (goals) {
    const perDay = (k) => recent(k) / 14;
    projection.identified = Math.round(totals.identified + perDay('identified') * daysLeft);
    projection.registered = Math.round(totals.registered + perDay('registered') * daysLeft);
    if (phase === 'pre') {
      const cr = totals.confirm_rate ?? 0;
      projection.confirmed = Math.round(projection.registered * cr);
      projection.visitors = Math.round(projection.confirmed * projection.show_up_assumption);
      projection.visitors_note = 'Assumption-based: projected confirmed registrations x show-up assumption. Walk-ins are not included.';
    } else {
      projection.visitors = totals.visitors;
      projection.visitors_note = phase === 'during' ? 'Event in progress: visitors so far.' : 'Actual verified external visitors.';
    }
    projection.visitors_vs_goal = projection.visitors - T.visitors_goal;
    projection.registered_vs_goal = projection.registered - T.registration_goal;
    projection.identified_vs_goal = projection.identified - T.identified_goal;
  }
  return { as_of: asOf, phase, target_version: T?.version || null, goals, projection, base, totals, campaigns, unattributed: unattr,
    exclusions: { ...excl, registrations_internal_excluded: db.registrations.filter((r) => r.registered_at <= cut && !ext(r.person_id)).length, people_non_external: db.people.filter((p) => p.person_type !== 'external' && p.first_seen_at <= cut).length },
    event_counts: evCount, dq: db.dq.removed, frac_elapsed: frac };
}

// ------------------------------------------------------------------ time series (cumulative, daily)
export function timeseries(db, ov, { from, to, campaign = null } = {}) {
  const f = from || db.event.history_start, t = to || db.event.history_end;
  const days = []; for (let d = f; d <= t; d = addDays(d, 1)) days.push(d);
  const idx = Object.fromEntries(days.map((d, i) => [d, i]));
  const z = () => days.map(() => 0);
  const ident = z(), reg = z(), vis = z(), spend = z();
  const conf = z(); // net change in confirmed per day
  const ext = (id) => db.ptype.get(id) === 'external';
  const ok = (c) => !campaign || (c || NONE) === campaign;
  const put = (arr, d, v = 1) => { const i = idx[d]; if (i !== undefined) arr[i] += v; else if (d < f) arr[0] += v; };
  for (const p of db.people) if (p.person_type === 'external' && ok(p.first_campaign_id)) put(ident, dayOf(p.first_seen_at));
  for (const r of db.registrations) if (ext(r.person_id) && ok(r.campaign_id)) put(reg, dayOf(r.registered_at));
  const cur = new Map();
  for (const h of db.history) {
    if (!ext(h.person_id)) continue;
    const r = db.regInfo.get(h.registration_id); if (!r || !ok(r.campaign_id)) continue;
    const prev = cur.get(h.registration_id);
    const d = dayOf(h.effective_at);
    if (prev !== 'confirmed' && h.status === 'confirmed') put(conf, d, 1);
    if (prev === 'confirmed' && h.status !== 'confirmed') put(conf, d, -1);
    cur.set(h.registration_id, h.status);
  }
  const seen = new Set();
  for (const c of db.checkins) {
    if (c.result !== 'admitted' || c.verification !== 'verified' || !ext(c.person_id) || seen.has(c.person_id)) continue;
    if (!ok(c.campaign_id || db.first.get(c.person_id))) continue;
    seen.add(c.person_id); put(vis, dayOf(c.occurred_at));
  }
  for (const r of ledger(db, ov)) if (ok(r.campaign_id)) put(spend, r.date, r.spend);
  let a = 0, b = 0, c2 = 0, d2 = 0, e = 0;
  return days.map((d, i) => {
    a += ident[i]; b += reg[i]; c2 += conf[i]; d2 += vis[i]; e += spend[i];
    const T = targetsAt(ov, eod(d));
    return { date: d, identified: a, registered: b, confirmed: c2, visitors: d2, spend: e,
      identified_goal: T?.identified_goal ?? null, registration_goal: T?.registration_goal ?? null, visitors_goal: T?.visitors_goal ?? null, budget: T?.budget ?? null };
  });
}

// ------------------------------------------------------------------ insights
export function insights(snap, ov) {
  const out = []; const g = snap.goals; const p = snap.projection;
  const pc = (v) => `${(v * 100).toFixed(0)}%`; const n = (v) => Math.round(v).toLocaleString('en-IN');
  if (g) {
    if (snap.phase === 'pre') {
      const rp = g.registered.pace, ip = g.identified.pace;
      if (rp !== null && rp < 0.9) out.push({ sev: 'high', title: 'Registrations are behind the straight-line pace to goal', detail: `${n(g.registered.actual)} registered vs ${n(g.registered.expected)} expected by this date (${pc(rp)}). Goal ${n(g.registered.goal)} under "${g.version}".` });
      else if (rp !== null) out.push({ sev: 'ok', title: 'Registrations are on or ahead of pace', detail: `${n(g.registered.actual)} vs ${n(g.registered.expected)} expected (${pc(rp)}).` });
      if (ip !== null && ip < 0.9) out.push({ sev: 'med', title: 'Identified people are behind pace', detail: `${n(g.identified.actual)} vs ${n(g.identified.expected)} expected (${pc(ip)}).` });
      if (p.visitors !== undefined) out.push({ sev: p.visitors_vs_goal < 0 ? 'high' : 'ok', title: p.visitors_vs_goal < 0 ? 'Projected visitors fall short of the goal' : 'Projected visitors meet the goal', detail: `Projection ${n(p.visitors)} vs goal ${n(g.visitors.goal)} (${p.visitors_vs_goal >= 0 ? '+' : ''}${n(p.visitors_vs_goal)}). ${p.visitors_note}` });
    } else {
      out.push({ sev: g.visitors.actual >= g.visitors.goal ? 'ok' : 'high', title: g.visitors.actual >= g.visitors.goal ? 'Visitor goal met' : 'Visitor goal missed', detail: `${n(g.visitors.actual)} verified external visitors vs goal ${n(g.visitors.goal)} (${pc(g.visitors.pct_of_goal)}, gap ${n(g.visitors.gap)}).` });
      if (g.registered.pct_of_goal < 1) out.push({ sev: 'med', title: 'Registration goal missed', detail: `${n(g.registered.actual)} registered vs goal ${n(g.registered.goal)}.` });
    }
    out.push({ sev: g.spend.pct > 1 ? 'high' : 'low', title: g.spend.pct > 1 ? 'Marketing spend is over budget' : 'Spend within budget', detail: `${inr(g.spend.spent)} spent of ${inr(g.budget)} (${pc(g.spend.pct)}).` });
  }
  for (const c of snap.campaigns) {
    if (c.status !== 'active') continue;
    if (c.zone === 'stop') out.push({ sev: 'high', cid: c.id, title: `${c.name}: stop or cut back`, detail: `${snap.base.basis_label} is ${inr(c.ratio * snap.base.metric)}, ${c.ratio.toFixed(1)}x the portfolio average of ${inr(snap.base.metric)}. ${c.reasons.join('; ')}` });
    if (c.zone === 'scale') out.push({ sev: 'opp', cid: c.id, title: `${c.name}: scale`, detail: `${snap.base.basis_label} is ${inr(c.ratio * snap.base.metric)}, ${(c.ratio).toFixed(2)}x the portfolio average, with no weak secondary signal.` });
    if (c.zone === 'change') out.push({ sev: 'med', cid: c.id, title: `${c.name}: change the approach`, detail: c.reasons.length ? c.reasons.join('; ') : `${snap.base.basis_label} is ${c.ratio.toFixed(2)}x the portfolio average.` });
    if (c.spend > 0 && c.share_spend !== null) {
      const resShare = snap.phase === 'post' ? c.share_visitors : c.share_registered;
      if (resShare !== null && c.share_spend - resShare > 0.12) out.push({ sev: 'med', cid: c.id, title: `${c.name}: spend share far above result share`, detail: `${pc(c.share_spend)} of spend produced ${pc(resShare)} of ${snap.phase === 'post' ? 'verified visitors' : 'registered people'}.` });
    }
    if (c.budget > 0 && c.spend > c.budget) out.push({ sev: 'high', cid: c.id, title: `${c.name}: over its budget cap`, detail: `${inr(c.spend)} spent vs cap ${inr(c.budget)}.` });
  }
  if (snap.unattributed.visitors > 0) out.push({ sev: 'low', title: 'Some verified visitors have no campaign', detail: `${n(snap.unattributed.visitors)} walk-in visitors cannot be attributed. They count in the total but in no campaign's cost per visitor.` });
  const rem = snap.dq; const dupTotal = Object.values(rem).reduce((a, b) => a + b, 0);
  out.push({ sev: 'low', title: 'Data cleaning applied', detail: `${dupTotal} repeated import rows removed (${Object.entries(rem).map(([k, v]) => `${k}: ${v}`).join(', ')}). Internal, staff and test people are excluded from attendee counts.` });
  return out;
}

// ------------------------------------------------------------------ briefing: plain-language summary + prioritised actions
export function briefing(snap, ov) {
  const g = snap.goals, p = snap.projection, t = snap.totals;
  const n = (v) => Math.round(v).toLocaleString('en-IN');
  const pc = (v) => `${Math.round(v * 100)}%`;
  let headline = '';
  if (g) {
    if (snap.phase === 'pre') headline = `${n(t.registered)} people have registered (${pc(g.registered.pace)} of the straight-line pace to the ${n(g.registered.goal)} goal). On current trends about ${n(p.visitors)} verified visitors would attend, ${p.visitors_vs_goal >= 0 ? 'above' : 'below'} the ${n(g.visitors.goal)} goal.`;
    else if (snap.phase === 'during') headline = `Event in progress: ${n(t.visitors)} verified external visitors so far against a goal of ${n(g.visitors.goal)}.`;
    else headline = `${n(t.visitors)} verified external visitors against a goal of ${n(g.visitors.goal)} (${g.visitors.actual >= g.visitors.goal ? 'goal met' : `${n(g.visitors.gap)} short`}). ${money(t.spend)} spent of ${money(g.budget)} approved.`;
  }
  const act = [];
  const addDays3 = addDays(snap.as_of, 3);
  for (const c of snap.campaigns) if (c.status === 'active' && c.zone === 'stop')
    act.push({ kind: 'stop', cid: c.id, title: `Stop or cut back ${c.name}`, detail: `${snap.base.basis_label} is ${money(c.ratio * snap.base.metric)}, ${c.ratio.toFixed(1)}x the portfolio average.${c.reasons.length ? ' ' + c.reasons.join('; ') + '.' : ''}`,
      question: `Why is ${c.name} in the Stop zone as of ${snap.as_of}, and what should I do with its unspent budget?`, task: { campaign_id: c.id, title: `Review and cut back ${c.name} (${c.ratio.toFixed(1)}x average cost)`, owner: c.owner, due: addDays3 } });
  if (snap.phase === 'pre' && g && g.registered.pace !== null && g.registered.pace < 0.9)
    act.push({ kind: 'pace', title: 'Registrations are behind pace', detail: `${n(g.registered.actual)} registered vs ${n(g.registered.expected)} expected by now. Look for the campaign with the biggest gap.`, question: `Where are we losing the most registrations as of ${snap.as_of}?` });
  const sc = snap.campaigns.filter((c) => c.status === 'active' && c.zone === 'scale').sort((a, b) => a.ratio - b.ratio).slice(0, 2);
  for (const c of sc) act.push({ kind: 'scale', cid: c.id, title: `Scale ${c.name}`, detail: `${snap.base.basis_label} is ${money(c.ratio * snap.base.metric)}, ${c.ratio.toFixed(2)}x the portfolio average, with no weak signal.`,
    question: `If I add budget to ${c.name} as of ${snap.as_of}, what would I gain? Use the reserve or a campaign in the Stop zone.`, task: { campaign_id: c.id, title: `Raise the cap and add a push for ${c.name}`, owner: c.owner, due: addDays3 } });
  return { headline, actions: act.slice(0, 4) };
}
const money = inr;

// ------------------------------------------------------------------ generic query tool
const TABLES = {
  people: { time: 'first_seen_at', person: 'person_id', fields: ['person_id', 'person_name', 'person_type', 'first_seen_at', 'first_touch_source', 'first_campaign_id'], campaign: 'first_campaign_id' },
  interactions: { time: 'occurred_at', person: 'person_id', fields: ['interaction_id', 'person_id', 'campaign_id', 'occurred_at', 'event_type'], campaign: 'campaign_id' },
  registrations: { time: 'registered_at', person: 'person_id', fields: ['registration_id', 'person_id', 'campaign_id', 'registered_at', 'status_as_of'], campaign: 'campaign_id' },
  checkins: { time: 'occurred_at', person: 'person_id', fields: ['event_id', 'person_id', 'registration_id', 'campaign_id', 'occurred_at', 'result', 'verification', 'source', 'person_type'], campaign: 'campaign_id' },
  daily_marketing: { time: 'date', fields: ['id', 'campaign_id', 'date', 'impressions', 'clicks', 'reach', 'sessions', 'starts', 'spend'], campaign: 'campaign_id' },
};
export const QUERY_TABLES = Object.fromEntries(Object.entries(TABLES).map(([k, v]) => [k, v.fields]));

export function query(db, ov, spec) {
  const T = TABLES[spec.table];
  if (!T) return { error: `Unknown table ${spec.table}. Tables: ${Object.keys(TABLES).join(', ')}` };
  const asOf = spec.as_of || db.event.history_end; const cut = eod(asOf);
  let rows;
  if (spec.table === 'daily_marketing') rows = ledger(db, ov).filter((r) => r.date <= asOf);
  else if (spec.table === 'registrations') {
    const latest = new Map(); for (const h of db.history) { if (h.effective_at > cut) break; latest.set(h.registration_id, h.status); }
    rows = db.registrations.filter((r) => r.registered_at <= cut).map((r) => ({ ...r, status_as_of: latest.get(r.registration_id) || null }));
  } else if (spec.table === 'checkins') rows = db.checkins.filter((r) => r.occurred_at <= cut).map((r) => ({ ...r, person_type: db.ptype.get(r.person_id) }));
  else rows = db[spec.table].filter((r) => r[T.time] <= cut);
  // default semantic filters unless raw
  if (!spec.raw) {
    if (spec.table === 'people') rows = rows.filter((r) => r.person_type === 'external');
    else if (spec.table === 'checkins') rows = rows.filter((r) => r.person_type === 'external' && r.result === 'admitted' && r.verification === 'verified');
    else if (T.person) rows = rows.filter((r) => db.ptype.get(r[T.person]) === 'external');
  }
  const getv = (r, f) => {
    if (f === 'campaign') return db.campById.get(r[T.campaign])?.name || (r[T.campaign] ? r[T.campaign] : 'Unattributed');
    if (f === 'day') return dayOf(String(r[T.time]));
    if (f === 'week') return weekStart(dayOf(String(r[T.time])));
    if (f === 'month') return dayOf(String(r[T.time])).slice(0, 7);
    return r[f];
  };
  const valid = new Set([...T.fields, 'campaign', 'day', 'week', 'month']);
  for (const f of spec.filters || []) if (!valid.has(f.field)) return { error: `Unknown field ${f.field} for ${spec.table}. Fields: ${[...valid].join(', ')}` };
  for (const f of spec.group_by || []) if (!valid.has(f)) return { error: `Unknown group_by ${f}. Fields: ${[...valid].join(', ')}` };
  const test = (r, f) => {
    const v = getv(r, f.field); const x = f.value;
    switch (f.op || 'eq') {
      case 'eq': return v === x || (v === null && (x === null || x === 'null')) || String(v) === String(x);
      case 'neq': return String(v) !== String(x);
      case 'in': return Array.isArray(x) && x.map(String).includes(String(v));
      case 'gte': return v >= x; case 'lte': return v <= x; case 'gt': return v > x; case 'lt': return v < x;
      case 'contains': return String(v).toLowerCase().includes(String(x).toLowerCase());
      default: return false;
    }
  };
  // campaign filters may be given as id or name
  const filters = (spec.filters || []).map((f) => (f.field === 'campaign' ? { ...f, value: db.campById.get(f.value)?.name || f.value } : f));
  rows = rows.filter((r) => filters.every((f) => test(r, f)));
  const m = spec.metric || { agg: 'count' };
  if (m.field && !valid.has(m.field)) return { error: `Unknown metric field ${m.field}.` };
  const groups = new Map();
  for (const r of rows) {
    const key = (spec.group_by || []).map((g) => getv(r, g));
    const k = JSON.stringify(key);
    if (!groups.has(k)) groups.set(k, { key, rows: [] });
    groups.get(k).rows.push(r);
  }
  const agg = (rs) => {
    if (m.agg === 'count_distinct') return new Set(rs.map((r) => getv(r, m.field))).size;
    if (m.agg === 'sum') return rs.reduce((t, r) => t + num(getv(r, m.field)), 0);
    if (m.agg === 'avg') return rs.length ? rs.reduce((t, r) => t + num(getv(r, m.field)), 0) / rs.length : null;
    return rs.length;
  };
  let result = [...groups.values()].map((g) => ({ ...Object.fromEntries((spec.group_by || []).map((f, i) => [f, g.key[i]])), value: agg(g.rows) }));
  result.sort((a, b) => (spec.group_by?.length === 1 && /day|week|month/.test(spec.group_by[0]) ? String(a[spec.group_by[0]]).localeCompare(String(b[spec.group_by[0]])) : num(b.value) - num(a.value)));
  const total = agg(rows);
  return { table: spec.table, as_of: asOf, metric: m, applied_defaults: spec.raw ? 'none (raw rows, only de-duplicated and cut off at as_of)' : (spec.table === 'checkins' ? 'external + admitted + verified' : 'external people only'), matching_rows: rows.length, total, groups: result.slice(0, spec.limit || 40), truncated: result.length > (spec.limit || 40) };
}

// ------------------------------------------------------------------ what-if: move budget between campaigns
export function whatIfMove(db, ov, asOf, fromId, toId, amount) {
  const s = snapshot(db, ov, asOf);
  const from = s.campaigns.find((c) => c.id === fromId), to = s.campaigns.find((c) => c.id === toId);
  amount = num(amount);
  if (!from || !to) return { ok: false, error: 'Unknown campaign id.' };
  if (amount <= 0) return { ok: false, error: 'Amount must be positive.' };
  if (from.budget > 0 && amount > from.budget_left) return { ok: false, error: `${from.name} has only ${inr(from.budget_left)} left under its cap.` };
  const bf = from.cost_per_registered, bt = to.cost_per_registered;
  if (!bf || !bt) return { ok: false, error: 'Not enough registration data to estimate.' };
  const mf = num(ov.settings?.marginal_factor) || 1.3;
  const gained = amount / (bt * mf), lost = amount / (bf * mf);
  const su = (c) => (s.phase === 'post' && c.show_up_registered !== null ? c.show_up_registered : (s.phase === 'post' ? s.base.show_up : num(ov.settings?.show_up) || 0.75) * (c.confirm_rate ?? s.base.confirm ?? 1));
  const dv = gained * su(to) - lost * su(from);
  return { ok: true, as_of: asOf, from: from.name, to: to.name, amount, extra_registered_in_to: Math.round(gained), registered_lost_in_from: Math.round(lost), net_registered: Math.round(gained - lost), net_visitors: Math.round(dv),
    assumptions: [`Marginal cost per registered person = ${mf}x the campaign's average so far (${inr(bt)} for ${to.name}, ${inr(bf)} for ${from.name}).`, s.phase === 'post' ? 'Show-up rates are the observed rates for each campaign.' : `Show-up = ${(num(ov.settings?.show_up) || 0.75) * 100}% assumption x each campaign's confirmation rate.`, 'Assumes the money can be spent at that cost within the remaining time.'] };
}

export function calculate(expr) {
  const clean = String(expr).replace(/,/g, '').replace(/\^/g, '**');
  if (!/^[0-9+\-*/().%\s]+$/.test(clean)) return { ok: false, error: 'Only numbers and + - * / ( ) % ^ are allowed.' };
  try {
    const v = Function(`"use strict"; return (${clean.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')})`)();
    if (!Number.isFinite(v)) return { ok: false, error: 'Result is not a finite number.' };
    return { ok: true, expression: expr, result: v };
  } catch { return { ok: false, error: 'Could not evaluate expression.' }; }
}

export const SUGGESTED_DATES = [
  ['2025-03-14', 'Before the revised plan (14 Mar)'],
  ['2025-03-31', 'Mid-campaign (31 Mar)'],
  ['2025-04-11', 'Day before the event (11 Apr)'],
  ['2025-04-20', 'End of data (20 Apr)'],
];
