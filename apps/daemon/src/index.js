import http from 'node:http';
import { createOpencodeClient } from './opencode-client.js';
import { createStore } from './store.js';

const PORT = Number(process.env.LYRA_DAEMON_PORT || 8787);
const client = createOpencodeClient();
const store = createStore();
let currentSessionId = null;
let currentModel = null; // { providerID, id }
let modelCatalog = [];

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

function modelKey(m) {
  if (!m) return null;
  const providerID = m.providerID || m.provider || 'opencode';
  const id = m.id || m.modelID;
  if (!id) return null;
  return `${providerID}/${id}`;
}

function normalizeModel(m) {
  if (!m) return null;
  const providerID = m.providerID || m.provider || 'opencode';
  const id = m.id || m.modelID;
  if (!id) return null;
  return { providerID, id, name: m.name || id };
}

async function refreshModels() {
  try {
    const models = await client.getModels();
    const list = Array.isArray(models) ? models : (models?.data ?? models?.providers?.flatMap((p) => p.models ?? []) ?? []);
    modelCatalog = list.map(normalizeModel).filter(Boolean);
    if (!currentModel && modelCatalog.length) {
      // prefer iceman-free, then first available
      const preferred = modelCatalog.find((m) => m.id === 'iceman-free') || modelCatalog[0];
      currentModel = { providerID: preferred.providerID, id: preferred.id };
    }
    return modelCatalog;
  } catch (err) {
    console.error('[lyra-daemon] refreshModels failed', err.message);
    return modelCatalog;
  }
}

function fallbackChain() {
  const preferredIds = ['iceman-free', 'deepseek-v4.1-flash-free', 'flint-40b-free', 'big-pickle', 'seaglass-alpha-free', 'tidepool-alpha-free'];
  const byId = new Map(modelCatalog.map((m) => [m.id, m]));
  const chain = [];
  const push = (m) => {
    if (!m) return;
    const k = modelKey(m);
    if (!k || chain.some((x) => modelKey(x) === k)) return;
    chain.push({ providerID: m.providerID, id: m.id });
  };
  push(currentModel);
  for (const id of preferredIds) push(byId.get(id));
  for (const m of modelCatalog) push(m);
  return chain;
}

function isFallbackError(err) {
  const status = err?.status;
  if ([429, 500, 502, 503, 504].includes(status)) return true;
  const msg = JSON.stringify(err?.data ?? err?.message ?? '').toLowerCase();
  return /(rate.?limit|quota|too many requests|overload|context|token|exceed|unavailable|capacity|busy)/.test(msg);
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

async function promptWithFallback(sessionId, text) {
  await refreshModels();
  const chain = fallbackChain();
  const tried = [];
  let lastErr = null;

  for (let i = 0; i < chain.length; i++) {
    const model = chain[i];
    const key = modelKey(model);
    tried.push(key);
    const started = Date.now();
    try {
      try { await client.setSessionModel(sessionId, model); } catch (e) { console.warn('[lyra-daemon] setSessionModel failed', key, e.message); }
      const before = await client.getMessages(sessionId);
      const beforeList = Array.isArray(before) ? before : (before?.data ?? []);
      const beforeIds = new Set(beforeList.map((m) => m?.id).filter(Boolean));

      await client.promptSession(sessionId, { text });

      const reply = await waitForAssistantReply(sessionId, beforeIds);
      const m = reply.raw?.model;
      const used = m ? { providerID: m.providerID || model.providerID, id: m.id || m.modelID || model.id } : model;
      const usedKey = modelKey(used);
      currentModel = used;
      const fallback = i > 0 ? { from: tried[0], to: usedKey, tried } : null;
      if (fallback) store.logModelEvent({ sessionId, fromModel: tried[0], toModel: usedKey, reason: lastErr?.message || 'fallback' });
      store.logMessage({ sessionId, role: 'assistant', model: usedKey, latencyMs: Date.now() - started, fallbackFrom: fallback?.from, fallbackTo: fallback?.to, ok: true });
      return { text: reply.text, model: usedKey, elapsedMs: reply.elapsedMs, fallback };
    } catch (err) {
      lastErr = err;
      console.error('[lyra-daemon] prompt failed', key, err.status, err.message);
      store.logMessage({ sessionId, role: 'assistant', model: key, latencyMs: Date.now() - started, ok: false, error: err.message });
      if (!isFallbackError(err) || i === chain.length - 1) break;
    }
  }
  throw lastErr || new Error('Error desconocido al consultar OpenCode');
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return json(res, 204, {});
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (req.method === 'GET' && url.pathname === '/health') {
      const info = await client.getInfo();
      return json(res, 200, { ok: true, opencode: info, model: modelKey(currentModel), sessionId: currentSessionId });
    }

    if (req.method === 'GET' && url.pathname === '/models') {
      const models = await refreshModels();
      return json(res, 200, { current: modelKey(currentModel), models: models.map((m) => ({ ...m, key: modelKey(m) })) });
    }

    if (req.method === 'POST' && url.pathname === '/model') {
      const body = await readBody(req);
      const key = body.model || body.key;
      if (!key) return json(res, 400, { error: 'model requerido (provider/id)' });
      const [providerID, ...rest] = String(key).includes('/') ? String(key).split('/') : ['opencode', String(key)];
      const id = rest.join('/');
      currentModel = { providerID, id };
      if (currentSessionId) {
        try { await client.setSessionModel(currentSessionId, currentModel); } catch {}
      }
      return json(res, 200, { ok: true, current: modelKey(currentModel) });
    }

    if (req.method === 'POST' && url.pathname === '/session') {
      const body = await readBody(req);
      const session = await client.createSession({ title: body.title || 'Lyra Desktop' });
      currentSessionId = session.id;
      store.saveSession({ id: session.id, opencodeSessionId: session.id, title: session.title || body.title || 'Lyra Desktop' });
      if (currentModel) {
        try { await client.setSessionModel(session.id, currentModel); } catch {}
      }
      return json(res, 200, { id: session.id, title: session.title, model: modelKey(currentModel) });
    }

    if (req.method === 'POST' && url.pathname === '/prompt') {
      const body = await readBody(req);
      const text = String(body.text || '').trim();
      if (!text) return json(res, 400, { error: 'text requerido' });
      const sessionId = body.sessionId || currentSessionId;
      if (!sessionId) return json(res, 400, { error: 'sessionId requerido' });
      store.logMessage({ sessionId, role: 'user', model: modelKey(currentModel), ok: true });
      const result = await promptWithFallback(sessionId, text);
      return json(res, 200, { sessionId, ...result });
    }

    if (req.method === 'GET' && url.pathname === '/stats') {
      return json(res, 200, { ok: true, db: store.path, ...store.stats() });
    }

    if (req.method === 'POST' && url.pathname === '/feedback') {
      const body = await readBody(req);
      store.addFeedback({ sessionId: body.sessionId || currentSessionId, messageMetaId: body.messageMetaId, rating: body.rating, note: body.note });
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { error: 'Not found' });
  } catch (err) {
    return json(res, 500, { error: err?.message || String(err), status: err?.status, data: err?.data });
  }
});

refreshModels().finally(() => {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[lyra-daemon] listening on http://127.0.0.1:${PORT}`);
    console.log(`[lyra-daemon] opencode: ${client.baseUrl}`);
    console.log(`[lyra-daemon] model: ${modelKey(currentModel) || 'auto'}`);
  });
});
