import React, { useState } from 'react';
import { fmtDate } from './shared.jsx';

const COLS = [['todo', 'To do'], ['doing', 'In progress'], ['done', 'Done']];

export default function Tasks({ db, ov, api, asOf }) {
  const [f, setF] = useState({ title: '', campaign_id: 'C02', owner: db.owners[0], due: asOf });
  const camp = (id) => db.campById.get(id)?.name || id;
  const add = () => { if (!f.title.trim()) return; api.addTask({ ...f, title: f.title.trim() }); setF({ ...f, title: '' }); };
  const owners = [...new Set([...db.owners, ...ov.tasks.map((t) => t.owner)])];
  return (
    <div>
      <section className="card">
        <h3>Add an action item</h3>
        <div className="rowflex wrap">
          <input className="grow" placeholder="What needs to happen?" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <select value={f.campaign_id} onChange={(e) => setF({ ...f, campaign_id: e.target.value })}>{db.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>{owners.map((o) => <option key={o}>{o}</option>)}</select>
          <label>Due <input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
          <button className="primary" onClick={add}>Add</button>
        </div>
        <p className="note">Overdue is judged against the dashboard date ({fmtDate(asOf)}).</p>
      </section>
      <div className="kanban">
        {COLS.map(([k, label]) => {
          const items = ov.tasks.filter((t) => t.status === k);
          return (
            <div className="col" key={k}>
              <h4>{label} <span className="badge neutral">{items.length}</span></h4>
              {items.map((t) => {
                const overdue = t.status !== 'done' && t.due < asOf;
                return (
                  <div className={`task ${overdue ? 'overdue' : ''}`} key={t.id}>
                    <div className="tt">{t.title}</div>
                    <div className="tm">{camp(t.campaign_id)} | {t.owner} | due {fmtDate(t.due)}{overdue ? ' | overdue' : ''}{t.source === 'ai' ? ' | from analyst' : ''}</div>
                    <div className="tact">
                      <select value={t.status} onChange={(e) => api.updateTask(t.id, { status: e.target.value })}>{COLS.map(([s, l]) => <option key={s} value={s}>{l}</option>)}</select>
                      <select value={t.owner} onChange={(e) => api.updateTask(t.id, { owner: e.target.value })}>{owners.map((o) => <option key={o}>{o}</option>)}</select>
                      <input type="date" value={t.due} onChange={(e) => api.updateTask(t.id, { due: e.target.value })} />
                      <button className="ghost sm" onClick={() => api.removeTask(t.id)}>Delete</button>
                    </div>
                  </div>
                );
              })}
              {!items.length && <div className="mut">Nothing here.</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
