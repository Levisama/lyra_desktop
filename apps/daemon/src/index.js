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
  if (typeof msg.text === 'string') return msg.text;
  const p = msg.payload ?? msg;
  if (typeof p.text === 'string') return p.text;
  if (Array.isArray(p.parts)) {
    return p.parts.map((part) => part?.text || part?.content || '').filter(Boolean).join('\n');
  }
  if (Array.isArray(msg.parts)) {
    return msg.parts.map((part) => part?.text || part?.content || '').filter(Boolean).join('\n');
  }
  if (typeof p.content === 'string') return p.content;
  return '';
}

async function waitForAssistantReply(sessionId, afterCount, timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const messages = await client.getMessages(sessionId);
    const list = Array.isArray(messages) ? messages : (messages?.data ?? []);
    if (list.length > afterCount) {
      const assistant = [...list].reverse().find((m) => (m.type === 'assistant' || m.role === 'assistant'));
      if (assistant) {
        const text = textFromMessage(assistant).trim();
        if (text) return { text, raw: assistant, count: list.length, elapsedMs: Date.now() - start };
      }
    }
    await new Promise((r) => setTimeout(r, 600));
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
      await client.promptSession(sessionId, { text });
      const reply = await waitForAssistantReply(sessionId, beforeList.length);
      return json(res, 200, { sessionId, text: reply.text, model: currentModel });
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
