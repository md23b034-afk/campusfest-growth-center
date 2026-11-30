"""Convert Attendee_Dataset.xlsx into public/attendee.json.
Raw rows are kept as supplied (duplicates included). The app's engine deduplicates by stable ID,
so the cleaning rules are visible in code and testable. Run: python3 scripts/build_data.py"""
import json, sys, pandas as pd

SRC = sys.argv[1] if len(sys.argv) > 1 else 'data/Attendee_Dataset.xlsx'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'public/attendee.json'
x = pd.ExcelFile(SRC)
t = lambda name: x.parse(name).dropna(how='all')

def ts(v):
    return None if pd.isna(v) else pd.Timestamp(v).isoformat(timespec='seconds')
def day(v):
    return None if pd.isna(v) else pd.Timestamp(v).strftime('%Y-%m-%d')
def s(v):
    return None if pd.isna(v) else str(v)
def n(v):
    return None if pd.isna(v) else (int(v) if float(v).is_integer() else float(v))

ev = t('Event').iloc[0]
out = {
  'event': {'name': ev.event_name, 'history_start': day(ev.history_start), 'history_end': day(ev.history_end),
            'starts_at': ts(ev.event_starts_at), 'ends_at': ts(ev.event_ends_at), 'timezone': ev.timezone, 'currency': ev.currency},
  'targets': [dict(effective_at=ts(r.effective_at), identified_goal=n(r.identified_external_people_goal), registration_goal=n(r.registration_goal),
                   visitors_goal=n(r.unique_external_visitors_goal), budget=n(r.marketing_budget_inr), version=r.target_version) for r in t('Targets').itertuples()],
  'campaigns': [dict(id=r.campaign_id, name=r.campaign_name, channel=r.channel, audience=r.target_audience, objective=r.objective,
                     owner_id=r.owner_id, owner=r.owner_name, planned_start=ts(r.planned_start_at), planned_end=ts(r.planned_end_at)) for r in t('Campaigns').itertuples()],
}
def table(df, cols, conv):
    return {'cols': cols, 'rows': [[f(getattr(r, c)) for c, f in zip(cols, conv)] for r in df.itertuples()]}

out['daily'] = table(t('Daily Marketing'),
  ['activity_id','campaign_id','activity_date','impressions','clicks','reported_reach','landing_page_sessions','registration_starts','marketing_spend_inr','platform'],
  [s,s,day,n,n,n,n,n,n,s])
out['people'] = table(t('People'), ['person_id','person_name','person_type','first_seen_at','first_touch_source','first_campaign_id'], [s,s,s,ts,s,s])
out['interactions'] = table(t('Interest and Engagement'), ['interaction_id','person_id','campaign_id','occurred_at','event_type'], [s,s,s,ts,s])
out['registrations'] = table(t('Registrations'), ['registration_id','person_id','campaign_id','registered_at'], [s,s,s,ts])
out['history'] = table(t('Registration History'), ['history_id','registration_id','person_id','campaign_id','effective_at','status'], [s,s,s,s,ts,s])
out['checkins'] = table(t('Check-ins'), ['event_id','person_id','registration_id','campaign_id','occurred_at','result','verification','source'], [s,s,s,s,ts,s,s,s])
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print({k: (len(v['rows']) if isinstance(v, dict) and 'rows' in v else len(v) if isinstance(v, list) else 1) for k, v in out.items()})
