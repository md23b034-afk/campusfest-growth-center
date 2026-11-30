import React from 'react';
import { inr } from '../lib/engine.js';

export const n = (v) => (v === null || v === undefined ? 'n/a' : Math.round(v).toLocaleString('en-IN'));
export const pct = (v, d = 0) => (v === null || v === undefined ? 'n/a' : `${(v * 100).toFixed(d)}%`);
export const money = inr;
export const fmtDate = (d) => { if (!d) return ''; const [, m, day] = d.split('-'); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]} ${+day}`; };
export const ZONE = { scale: ['Scale', 'z-scale'], keep: ['Keep', 'z-keep'], change: ['Change', 'z-change'], stop: ['Stop', 'z-stop'], nodata: ['No data', 'z-none'] };

export function actionText(c, snap) {
  const b0 = snap.base.basis_label, b = b0[0].toUpperCase() + b0.slice(1), avg = snap.base.metric ? money(snap.base.metric) : 'n/a';
  switch (c.zone) {
    case 'scale': return `Raise its cap. ${b} is ${c.ratio.toFixed(2)}x the ${avg} average.`;
    case 'stop': return `Cut back or stop. ${b} is ${c.ratio.toFixed(2)}x the ${avg} average. Move the unspent cap to a Scale campaign.`;
    case 'change': return c.reasons.length ? `Fix before adding money: ${c.reasons.join('; ')}.` : `${b} is ${c.ratio.toFixed(2)}x average. Test a cheaper variant.`;
    case 'keep': return 'Hold the budget and keep monitoring.';
    default: return 'Not enough data yet.';
  }
}

export function Tile({ label, value, sub, tone, hint }) {
  return <div className={`tile ${tone || ''}`} title={hint || ''}><div className="tl">{label}{hint ? <span className="info" aria-hidden="true">i</span> : null}</div><div className="tv">{value}</div><div className="ts">{sub}</div></div>;
}
