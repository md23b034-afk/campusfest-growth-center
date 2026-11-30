import React, { useEffect, useRef, useState } from 'react';

const SUGGESTIONS = [
  'Where are we losing the most visitors, and which campaign should I scale or stop?',
  'Which campaign should I cut, and what if I move its unspent cap to Student Referrals?',
  'Are we on track for the visitor goal as of this date? Show the math.',
  'How many people from Paid Social registered in March but did not attend?',
  'What was ticket revenue?',
];

function Rich({ text }) {
  return (
    <div className="rich">
      {text.split('\n').map((line, i) => {
        const bullet = /^\s*[-*]\s+/.test(line);
        const parts = line.replace(/^\s*[-*]\s+/, '').split(/\*\*(.+?)\*\*/g);
        return <div key={i} className={bullet ? 'bl' : ''}>{bullet && '• '}{parts.map((p, j) => (j % 2 ? <b key={j}>{p}</b> : p))}</div>;
      })}
    </div>
  );
}

export default function Chat({ ov, asOf, onApply }) {
  const [msgs, setMsgs] = useState([]);       // {role, content, trace?, proposals?, error?}
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState({});       // proposal key -> 'applied' | 'dismissed' | error text
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }); }, [msgs, busy]);

  async function send(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput('');
    const next = [...msgs, { role: 'user', content: q }];
    setMsgs(next);
    setBusy(true);
    try {
      const r = await fetch('/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // The team's current edits and the dashboard date go with every question. The server loads the original dataset itself.
        body: JSON.stringify({ messages: next.filter((m) => !m.error).map(({ role, content }) => ({ role, content })), overlay: ov, asOf }),
      });
      let j = {};
      try { j = await r.json(); } catch { /* non-JSON */ }
      if (!r.ok) throw new Error(j.error || `Server returned ${r.status}. Is the /api/chat route running?`);
      setMsgs([...next, { role: 'assistant', content: j.reply, trace: j.trace, proposals: j.proposals }]);
    } catch (e) {
      setMsgs([...next, { role: 'assistant', content: `The analyst is unavailable: ${e.message}`, error: true }]);
    }
    setBusy(false);
  }

  const apply = (key, p) => { const r = onApply(p); setDone((d) => ({ ...d, [key]: r.error ? `Not applied: ${r.error}` : 'applied' })); };

  return (
    <div className="chatbox">
      <div className="chead"><b>Growth analyst</b><span className="mut">Answers from your saved data only</span></div>
      <div className="cbody">
        {!msgs.length && (
          <div className="sugg">
            <p className="mut">Ask about performance, bottlenecks, budget moves or tasks. Try:</p>
            {SUGGESTIONS.map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role} ${m.error ? 'err' : ''}`}>
            <Rich text={m.content} />
            {m.trace?.length > 0 && <div className="trace">Data used: {[...new Set(m.trace.map((t) => t.tool))].join(', ')}</div>}
            {m.proposals?.map((p, k) => {
              const key = `${i}-${k}`; const st = done[key];
              return (
                <div className="prop" key={key}>
                  <div className="ph">{p.type === 'create_task' ? 'Proposed task' : p.type === 'move_budget' ? 'Proposed budget move' : 'Proposed status change'}</div>
                  {p.type === 'create_task' && <div>{p.title}<div className="mut">{p.campaign_name} | {p.owner} | due {p.due}</div></div>}
                  {p.type === 'move_budget' && <div>Move ₹{Number(p.amount).toLocaleString('en-IN')} of cap from {p.from_name} to {p.to_name}<div className="mut">{p.reason}</div></div>}
                  {p.type === 'set_status' && <div>Set {p.campaign_name} to {p.status}<div className="mut">{p.reason}</div></div>}
                  {!st && <div className="pa"><button className="primary sm" onClick={() => apply(key, p)}>Confirm</button><button className="ghost sm" onClick={() => setDone({ ...done, [key]: 'dismissed' })}>Dismiss</button></div>}
                  {st === 'applied' && <div className="ok">Applied and saved.</div>}
                  {st === 'dismissed' && <div className="mut">Dismissed.</div>}
                  {st && st !== 'applied' && st !== 'dismissed' && <div className="neg">{st}</div>}
                </div>
              );
            })}
          </div>
        ))}
        {busy && <div className="msg assistant mut">Checking the data...</div>}
        <div ref={end} />
      </div>
      <div className="cin">
        <input value={input} placeholder="Ask about the campaign data" onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="primary" disabled={busy || !input.trim()} onClick={() => send()}>Send</button>
      </div>
    </div>
  );
}
