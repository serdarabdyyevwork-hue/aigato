// Free AI for the assistant, behind the same small interface the Worker used with Claude:
// client.messages.create({ system, messages, tools?, stream?, max_tokens }) -> a Claude-shaped answer
// ({ content, stop_reason, usage, model }) or, with stream, Claude-shaped stream events.
// So worker.js and its tests stay as they were; only this file knows the providers.
//
// 1. Gemini (Google AI Studio key, GEMINI_API_KEY, free tier) through its OpenAI-compatible endpoint.
// 2. Cloudflare Workers AI (binding AI; free daily amount, then it stops: it never charges on the free plan).

export class LLMError extends Error {
  constructor(status, why) { super('llm ' + status); this.name = 'LLMError'; this.status = status; this.why = why || ''; }
}

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const STOP = { stop: 'end_turn', length: 'max_tokens', tool_calls: 'tool_use', function_call: 'tool_use', content_filter: 'refusal' };

// Claude-style request -> OpenAI-style messages and tools.
export function toOpenAI(p) {
  const system = Array.isArray(p.system) ? p.system.map((b) => b.text).join('\n\n') : (p.system || '');
  const messages = [...(system ? [{ role: 'system', content: system }] : []), ...p.messages.map((m) => ({ role: m.role, content: m.content }))];
  const tools = p.tools && p.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));
  return { messages, ...(tools ? { tools } : {}), max_tokens: p.max_tokens };
}
function parseArgs(a) {
  if (a && typeof a === 'object') return a;
  try { return JSON.parse(a || '{}'); } catch { return null; }
}
// OpenAI-style answer -> Claude-style answer.
function fromOpenAI(msg, finish, usage, model) {
  const content = [];
  if (msg && typeof msg.content === 'string' && msg.content) content.push({ type: 'text', text: msg.content });
  for (const c of (msg && msg.tool_calls) || []) {
    const f = c.function || c, input = parseArgs(f.arguments);
    if (input) content.push({ type: 'tool_use', name: f.name, input });
  }
  const stop = content.some((b) => b.type === 'tool_use') ? 'tool_use' : (STOP[finish] || 'end_turn');
  return { model, content, stop_reason: stop, usage: { input_tokens: usage && usage.prompt_tokens, output_tokens: usage && usage.completion_tokens } };
}
// A finished answer as the stream events the Worker reads (for providers that cannot stream tool calls).
async function* asEvents(res) {
  yield { type: 'message_start', message: { model: res.model, usage: { input_tokens: res.usage.input_tokens } } };
  for (let i = 0; i < res.content.length; i++) {
    const b = res.content[i];
    if (b.type === 'text') { yield { type: 'content_block_start', index: i, content_block: { type: 'text' } }; yield { type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: b.text } }; }
    else { yield { type: 'content_block_start', index: i, content_block: { type: 'tool_use', name: b.name } }; yield { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } }; }
    yield { type: 'content_block_stop', index: i };
  }
  yield { type: 'message_delta', delta: { stop_reason: res.stop_reason }, usage: { output_tokens: res.usage.output_tokens } };
}

// Server-sent events of an OpenAI-style stream -> Claude-style events. Text is block 0, tool call n is block n + 1.
export async function* sseEvents(body, model) {
  const reader = body.getReader(), dec = new TextDecoder(), tools = {};
  let buf = '', finish = '', usage = {};
  yield { type: 'message_start', message: { model, usage: {} } };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.usage) usage = j.usage;
      const ch = (j.choices || [])[0];
      if (!ch) continue;
      if (ch.finish_reason) finish = ch.finish_reason;
      const d = ch.delta || {};
      if (typeof d.content === 'string' && d.content) yield { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: d.content } };
      for (const c of d.tool_calls || []) {
        const i = (c.index || 0) + 1, f = c.function || {};
        if (!tools[i]) { tools[i] = true; yield { type: 'content_block_start', index: i, content_block: { type: 'tool_use', name: f.name } }; }
        if (f.arguments) yield { type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: typeof f.arguments === 'string' ? f.arguments : JSON.stringify(f.arguments) } };
      }
    }
  }
  for (const i of Object.keys(tools)) yield { type: 'content_block_stop', index: Number(i) };
  yield { type: 'message_delta', delta: { stop_reason: Object.keys(tools).length ? 'tool_use' : (STOP[finish] || 'end_turn') }, usage: { input_tokens: usage.prompt_tokens, output_tokens: usage.completion_tokens } };
}

export function geminiClient(key, fetchFn) {
  const go = fetchFn || ((...a) => fetch(...a));
  return { messages: { async create(p, signal) {
    let r;
    try {
      r = await go(GEMINI_URL, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model: p.model, ...toOpenAI(p), ...(p.stream ? { stream: true } : {}) })
      });
    } catch (e) { throw new LLMError(502, 'network'); }   // not reached, or dropped: withFallback goes on
    if (!r.ok) {
      // Only Google's own short code (like RESOURCE_EXHAUSTED) goes to the log: its message might repeat the question.
      let why = ''; try { const e = await r.json(); why = String(((Array.isArray(e) ? e[0] : e).error || {}).status || '').replace(/[^A-Z_]/g, '').slice(0, 40); } catch { /* no reason given */ }
      throw new LLMError(r.status, why);
    }
    if (p.stream) return sseEvents(r.body, p.model);
    const d = await r.json().catch(() => { throw new LLMError(502, 'bad json'); }), ch = (d.choices || [])[0] || {};
    return fromOpenAI(ch.message, ch.finish_reason, d.usage, d.model || p.model);
  } } };
}

// Gemini mostly starts answering in 1 to 5 seconds, but one time in three it took 7 to 17 (measured 2026-12-22). After `ms`
// the same question goes out once more; the first answer is used and the other request is dropped. Costs one more free answer.
// After `limit` both are dropped, so the backup can still answer before the phone gives up (30 s).
export function hedged(client, ms, limit = 12000) {
  return { messages: { async create(p) {
    const t0 = Date.now(), stop = [], ask = (n) => { stop[n] = new AbortController(); return client.messages.create(p, stop[n].signal).then((r) => ({ r, n })); };
    let timer, end; const first = ask(0), late = new Promise((ok) => { timer = setTimeout(ok, ms); }), over = new Promise((ok, no) => { end = setTimeout(() => no(new LLMError(504, 'slow')), limit); });
    try {
      // A failure before the time is up is thrown at once: withFallback knows what to do with it.
      const win = await Promise.race([first, late, over]) || await Promise.race([Promise.any([first, ask(1)]).catch((e) => { throw e.errors[0]; }), over]);
      stop.forEach((c, n) => { if (n !== win.n) c.abort(); });
      console.log(JSON.stringify({ ai_ms: Date.now() - t0, asked: stop.length, used: win.n + 1 }));
      return win.r;
    } catch (e) {
      if (e.why === 'slow') stop.forEach((c) => c.abort());
      if (stop.length > 1) e.tried = true;   // asked twice already: withFallback does not ask a third time
      throw e;
    } finally { clearTimeout(timer); clearTimeout(end); }
  } } };
}

// Gemini fails now and then (5xx) or hits its free daily limit (429): retry a 5xx once, then ask the backup.
export function withFallback(primary, backup) {
  return { messages: { async create(p) {
    try { return await primary.messages.create(p); }
    catch (e) {
      if (!(e instanceof LLMError)) throw e;
      if (e.status >= 500 && !e.tried) { try { return await primary.messages.create(p); } catch (e2) { if (!backup) throw e2; } }
      if (!backup) throw e;
      return backup.messages.create(p);
    }
  } } };
}

export function workersAiClient(ai, model) {
  // small: its free day is short, so chat() sends it fewer tables.
  return { small: true, messages: { async create(p) {
    let d;
    try { d = await ai.run(model, toOpenAI(p)); }
    catch (e) { throw new LLMError(/429|limit|neuron/i.test(String(e && e.message)) ? 429 : 502); }
    // Newer models answer OpenAI-style (choices), older ones { response, tool_calls }.
    const ch = (d.choices || [])[0];
    const msg = ch ? ch.message : { content: typeof d.response === 'string' ? d.response : (d.response ? JSON.stringify(d.response) : ''), tool_calls: d.tool_calls };
    const res = fromOpenAI(msg, ch && ch.finish_reason, d.usage, model);
    return p.stream ? asEvents(res) : res;
  } } };
}
