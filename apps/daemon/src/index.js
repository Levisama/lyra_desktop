import http from 'node:http';
import { createOpencodeClient } from './opencode-client.js';

const PORT = Number(process.env.LYRA_DAEMON_PORT || 8787);
const client = createOpencodeClient();
let currentSessionId = null;
let currentModel = null;

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(data);
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return { raw }; }
}

function textFromMessage(msg) {
  if (!msg) return '';
  const pickParts = (parts) => {
    if (!Array.isArray(parts)) return '';
    return parts
      .filter((part) => part && part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text.trim())
      .filter(Boolean)
      .join('\n\n')
      .trim();
  };

  if (typeof msg.text === 'string' && msg.text.trim()) return msg.text.trim();
  if (typeof msg.content === 'string' && msg.content.trim()) return msg.content.trim();

  const contentText = pickParts(msg.content);
  if (contentText) return contentText;
  const partsText = pickParts(msg.parts);
  if (partsText) return partsText;

  const p = msg.payload ?? {};
  if (typeof p.text === 'string' && p.text.trim()) return p.text.trim();
  if (typeof p.content === 'string' && p.content.trim()) return p.content.trim();
  const pContent = pickParts(p.content);
  if (pContent) return pContent;
  const pParts = pickParts(p.parts);
  if (pParts) return pParts;

  return '';
}

async function waitForAssistantReply(sessionId, beforeIds = new Set(), timeoutMs = 180000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const messages = await client.getMessages(sessionId);
    const list = Array.isArray(messages) ? messages : (messages?.data ?? []);
    for (const m of list) {
      if (!m || beforeIds.has(m.id)) continue;
      if (m.type === 'assistant' || m.role === 'assistant') {
        const text = textFromMessage(m).trim();
        if (text) return { text, raw: m, count: list.length, elapsedMs: Date.now() - start };
      }
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error('Timeout esperando respuesta de OpenCode');
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return json(res, 204, {});
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      const info = await client.getInfo();
      return json(res, 200, { ok: true, opencode: info, model: currentModel, sessionId: currentSessionId });
    }

    if (req.method === 'POST' && url.pathname === '/session') {
      const body = await readBody(req);
      const session = await client.createSession({ title: body.title || 'Lyra Desktop' });
      currentSessionId = session.id;
      return json(res, 200, { id: session.id, title: session.title });
    }

    if (req.method === 'POST' && url.pathname === '/prompt') {
      const body = await readBody(req);
      const text = String(body.text || '').trim();
      if (!text) return json(res, 400, { error: 'text requerido' });
      const sessionId = body.sessionId || currentSessionId;
      if (!sessionId) return json(res, 400, { error: 'sessionId requerido' });

      const before = await client.getMessages(sessionId);
      const beforeList = Array.isArray(before) ? before : (before?.data ?? []);
      const beforeIds = new Set(beforeList.map((m) => m?.id).filter(Boolean));
      await client.promptSession(sessionId, { text });
      const reply = await waitForAssistantReply(sessionId, beforeIds);
      const m = reply.raw?.model;
      const model = m ? `${m.providerID || 'opencode'}/${m.id || m.modelID || 'unknown'}` : currentModel;
      currentModel = model;
      return json(res, 200, { sessionId, text: reply.text, model, elapsedMs: reply.elapsedMs });
    }

    return json(res, 404, { error: 'Not found' });
  } catch (err) {
    return json(res, 500, { error: err?.message || String(err), status: err?.status, data: err?.data });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[lyra-daemon] listening on http://127.0.0.1:${PORT}`);
  console.log(`[lyra-daemon] opencode: ${client.baseUrl}`);
});
