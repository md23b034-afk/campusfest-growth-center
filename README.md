# CampusFest 2025 Growth Center

Growth command center for **Challenge A: Attendee Growth**, built on the supplied `Attendee_Dataset.xlsx`. It goes with the 3-slide strategy deck. It measures the funnel on any "as of" date, diagnoses campaigns, supports scale / change / stop decisions, manages tasks, and has an embedded AI analyst that answers from the real data.

## What it does (mapped to the brief)

| Brief requirement | Where |
|---|---|
| 1. Measure performance | **Overview**: funnel (identified, engaged, registered, confirmed, verified visitors) against the goals in force on the selected date, cumulative chart with goal lines, spend vs approved budget, cost per registered person and per verified visitor |
| 2. Diagnose performance | **Overview** scorecard and **Campaigns** drill-down: conversion, confirmation, show-up, opt-out, spend share vs result share, a zone per campaign with the reasons |
| 3. Support decisions | Zones (Scale / Keep / Change / Stop) with a recommended action. The analyst can estimate a budget move and states its assumptions |
| 4. Manage execution | **Plan and data**: edit targets (versioned), budget caps, decision thresholds, and the daily marketing ledger (edit, add, hide rows). **Tasks**: owners, due dates, status. Every edit recalculates every number |
| 5. Embedded AI analyst | Right-hand panel. Gemini function calling over the real dataset and your edits. Proposes tasks, budget moves and status changes that only happen after you press Confirm |

## Interface

- **Briefing card** at the top of Overview: a plain-language summary for the selected date and up to four prioritised actions (stop, pace, scale). Each has **Ask the analyst** (sends a ready-made question) and **Add as task** (creates a task with owner and due date). The briefing updates as you edit data or confirm proposals.
- **Timeline slider** under the header, with the plan change (15 Mar) and event days marked, plus date picker, -7d/+7d and quick jumps. Everything on screen follows the selected date.
- **Sticky header and tabs**, tab shown in the URL (`#campaigns`), tooltips on the key tiles that state the exact definition.
- **Analyst panel**: suggested questions, "Data used" with expandable tool calls, copy answer, clear chat, typing indicator, confirm cards for proposed actions.

## The dataset rules, and where they are enforced (`src/lib/engine.js`)

| Rule from the dataset's Read me | How the code handles it |
|---|---|
| A date means the **end of that day in IST**; no later outcome in an earlier snapshot | Every snapshot cuts at `YYYY-MM-DDT23:59:59`. Charts show nothing after the selected date. Test: 0 visitors on 11 Apr, 1,430 on 12 Apr |
| **Exact repeated IDs** are import copies | De-duplicated by `activity_id`, `history_id`, `event_id` (and the others). Removed: 2 daily rows, 4 history rows, 20 check-ins |
| **Latest eligible status version** per registration | Replays registration history up to the date. Test: person E0001 is interested, confirmed, cancelled, confirmed over time |
| **Actual attendance** = admitted AND verified AND external | Distinct people. Denied, pending, unverified, internal, staff and test excluded (40 non-external admissions, 30 pending/unverified, 50 denied) |
| A new registration or status version is not a new person | Everything counts distinct `person_id` |
| Daily campaign counts are **anonymous**, not people | Shown separately, labelled "events, not people". Summed reach is never treated as unique people |
| **Targets and budget change over time** | The latest target version effective on the date applies (launch plan until 15 Mar 09:00, revised plan after) |
| Campaign attribution is a source relationship, not causation | First-touch (recorded source) is used and stated. 125 walk-ins have no campaign. The analyst is told it cannot prove incremental attendance |
| Spend is net posted INR (negative = credit) | Summed as given. The 2 "ledger adjustment" credits are included |

## Headline numbers on the original data (20 Apr 2025)

3,625 identified external people (goal 3,600), 2,800 registered (goal 3,200), 2,500 confirmed, **2,050 verified external visitors** (goal 2,200), ₹2,74,000 spent of ₹3,00,000. Only confirmed people attended (77% of confirmed). Paid Social and Creator Partners took 55% of spend for 25% of visitors.
All verified against an independent pandas computation at six dates (see `tests/engine.test.js`).

## Decision rules (zones)

Basis: **cost per registered person** before the event, **cost per verified visitor** after it (>= 14 Apr), compared with the portfolio average of attributed campaigns.
- **Stop**: 1.5x average or worse.
- **Scale**: 0.7x or better and no weak secondary signal.
- **Change**: a weak signal: registration conversion, confirmation (before) or show-up (after) below 0.85x the portfolio rate, or opt-out above 20% of emailed people.
- **Keep**: otherwise.
All thresholds are editable under Plan and data.

## Assumptions (not in the source data)

- **Per-campaign budget caps.** The source has one approved budget per target version. Each cap starts at the campaign's actual final spend rounded up to ₹1,000; the rest of the total (₹26,000) is an unallocated reserve.
- **Show-up before the event** is a planning assumption (75% of confirmed), editable.
- **Projection before the event** = current registered + last-14-day rate to the event, x current confirmation rate x show-up assumption. Walk-ins excluded.
- **Pace** = goal x share of time elapsed from 15 Jan to the event start (straight line).
- **What-if budget moves** assume the moved money performs at 1.3x the receiving campaign's average cost (editable).
- Default tasks are examples I wrote.

## How the AI analyst works

1. Each question sends `{messages, overlay (your edits), asOf}` to `/api/chat`.
2. The **server loads the original dataset itself** (`public/attendee.json`) and runs a Gemini function-calling loop (up to 8 rounds). The model has no data in its prompt.
3. Tools: `get_snapshot`, `get_campaigns`, `get_timeseries`, `compare_dates`, `query_data` (a safe filter/group/count/sum over the raw tables, with de-duplication, cutoff and the default definitions applied), `get_plan`, `list_tasks`, `calculate`, `what_if_budget_move`, `propose_task`, `propose_budget_move`, `propose_campaign_status`.
4. The same engine code feeds the dashboard and the tools, so they cannot disagree.
5. Dates outside 15 Jan to 20 Apr 2025 are refused by the tools instead of guessed.
6. If the configured model is not available to your key, the server tries `gemini-2.5-flash`, `gemini-2.0-flash` and `gemini-flash-latest` in turn, and retries once on a 429/503. Set `GEMINI_MODEL` to force a specific model.
7. `propose_*` tools only return a proposal. The UI shows **Confirm / Dismiss**; on Confirm the app re-validates (for example that the cap still has room as of the date) and saves.
8. The system prompt states what the data can and cannot do (no revenue, no demographics, no causal proof, nothing after 20 Apr 2025, no sponsor data in this app).

Questions worth testing:
- "As of 31 March, which campaign should I stop?" then "what if I move its unspent cap to Student Referrals?"
- "How many verified visitors were there on 12 April?" (1,430)
- "How many internal or staff people were admitted?" (admitted but excluded)
- "What was ticket revenue?" (must say the data cannot answer)
- "Did Paid Social cause the attendance?" (must say association only)
- Change the revised visitor goal in Plan and data, then ask whether the goal was met.
- "What was the goal on 14 March vs 16 March?" (launch vs revised plan)

## Setup

Requires Node 18+.

```bash
npm install
cp .env.example .env     # add GEMINI_API_KEY (free key: https://aistudio.google.com)
npm run dev              # app and /api/chat on http://localhost:5173
npm test                 # 26 tests, no network needed
npm run build
```

Edits are saved in the browser (localStorage) unless you add Supabase. The original dataset is never changed: **Reset to original data** restores the default plan.

### Deploy on Vercel (gives you the link to submit)
1. Push this folder to a GitHub repository.
2. In Vercel: **Add New Project**, import the repository. Framework: Vite (auto-detected). Build command `npm run build`, output `dist`.
3. Add environment variable `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-2.5-flash`).
4. Deploy. `api/chat.js` runs as a serverless function; `vercel.json` includes the dataset file for it.

### Optional: Supabase (shared, persistent edits across devices)
1. Create a project and run `supabase/schema.sql` in the SQL editor.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to Vercel (or `.env`).
3. Redeploy. The app writes the default plan to the empty table the first time it loads.

### Rebuild the data file
`npm run data` converts `data/Attendee_Dataset.xlsx` into `public/attendee.json` (needs Python with pandas and openpyxl). Raw rows, including repeated import rows, are kept so the engine's cleaning is visible.

## Project layout
```
src/lib/engine.js     snapshot, timeseries, insights, query, what-if (all the data rules)
src/lib/tools.js      AI tool definitions, system prompt, confirm-then-apply
src/lib/store.js      persistence of edits (Supabase or localStorage)
src/components/       Overview, Campaigns, Plan and data, Tasks, Chat
api/chat.js           Gemini function-calling loop (Vercel function)
public/attendee.json  the dataset (converted from the xlsx)
scripts/              build_data.py, deck_numbers.mjs (every number in the strategy deck)
tests/                engine.test.js, tools.test.js
```

## Tools used
React 18, Vite 5, Recharts, Supabase (optional), Google Gemini API, Vercel. Built with AI assistance (Claude). Logic is covered by tests and checked against pandas.

## What was tested, and what was not

Tested:
- 26 automated tests: six dates against pandas (identified, registered, status counts, visitors, spend, target version), per-campaign numbers, de-duplication counts, exclusions, no leakage, latest-status replay, time series, overlay edits, zones, projection, the query tool, what-if, calculator, proposals and re-validation, and the full tool-calling loop with a **stubbed** Gemini.
- Browser test (Playwright): date travel, edits that persist after reload (targets, ledger rows), tasks, clear error when the API key is missing, Confirm on three proposal types, Reset.

**Not tested:**
- **Live Gemini calls.** The request format follows Google's documented REST API and the key is sent as a header, but I could not reach the API from my build environment. The first real run may need a small fix (for example the model name). Check this first.
- **Live Supabase.** The Supabase path was not run against a real project.
- The quality of the model's free-text answers on unfamiliar questions. The tools and prompt are designed to keep it grounded, but only a real run shows how it behaves.
- The Vercel deployment itself.

## Known limitations
- Per-campaign budget caps, show-up before the event, the marginal-cost factor and the zone thresholds are my assumptions.
- Attribution is first-touch only. Last-touch or multi-touch would give different campaign numbers.
- Registrations and check-ins are read-only. Only targets, caps, status, ledger rows, settings and tasks can be edited.
- The Sponsor dataset was provided but this app covers Challenge A only.
- No login. Supabase policies in `schema.sql` are open to the anon key so the demo works without sign-in: replace them before real use. Last write wins on concurrent edits.
- The server trusts the `overlay` the browser sends (edits only; the dataset itself is loaded server-side).
