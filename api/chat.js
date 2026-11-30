import { SYSTEM_PROMPT, TOOL_DECLS, runTool } from '../src/lib/tools.js';
import { getDb } from '../src/lib/server-db.js';

const MAX_ROUNDS = 8;
// If the configured model is not available to this key, try these in order.
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.0-flash', 'gemini-flash-latest'];
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Exported so the tool loop can be tested with a stubbed fetch.
export async function chatLoop({ messages, overlay, asOf, db, key, model, fetchImpl = fetch, sleep = defaultSleep }) {
  const models = [...new Set([model, ...FALLBACK_MODELS].filter(Boolean))]; let mi = 0;
  const contents = messages.slice(-14).map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content).slice(0, 4000) }] }));
  const ctx = { db, ov: overlay, asOf, proposals: [] };
  const trace = [];
  const system = `${SYSTEM_PROMPT}\n\nCONTEXT: the dashboard is currently set to ${asOf}. Use this date when the user does not name one.`;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let r, tries = 0;
    for (;;) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${models[mi]}:generateContent`;
      r = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, tools: [{ functionDeclarations: TOOL_DECLS }], generationConfig: { temperature: 0.2 } }),
      });
      if (r.ok) break;
      const body = await r.text();
      const modelProblem = (r.status === 404 || r.status === 400) && /model|not found|not supported|unsupported/i.test(body);
      if (modelProblem && mi < models.length - 1) { mi++; continue; }            // try the next model
      if ((r.status === 429 || r.status === 503) && tries < 1) { tries++; await sleep(1500); continue; } // one polite retry
      throw new Error(`Gemini API error ${r.status} (${models[mi]}): ${body.slice(0, 300)}`);
    }
    const j = await r.json();
    const parts = j.candidates?.[0]?.content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) {
      const reply = parts.map((p) => p.text || '').join('').trim();
      return { reply: reply || 'I could not produce an answer.', trace, proposals: ctx.proposals, model: models[mi] };
    }
    contents.push({ role: 'model', parts });
    const responses = calls.map((p) => {
      const { name, args } = p.functionCall;
      let result;
      try { result = runTool(name, args, ctx); } catch (e) { result = { error: String(e.message || e) }; }
      trace.push({ tool: name, args: args || {} });
      return { functionResponse: { name, response: { result } } };
    });
    contents.push({ role: 'user', parts: responses });
  }
  return { reply: 'I used too many steps without a final answer. Try a narrower question.', trace, proposals: ctx.proposals };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: 'GEMINI_API_KEY is not set on the server. Add it in your environment variables.' });
  const { messages, overlay, asOf } = req.body || {};
  if (!Array.isArray(messages) || !messages.length || !overlay?.budgets || !/^\d{4}-\d{2}-\d{2}$/.test(asOf || '')) return res.status(400).json({ error: 'Send {messages, overlay, asOf}.' });
  try {
    const out = await chatLoop({ messages, overlay, asOf, db: getDb(), key, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' });
    return res.status(200).json(out);
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
}

