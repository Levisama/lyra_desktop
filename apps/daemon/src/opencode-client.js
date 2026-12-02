import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

function readServiceConfig() {
  try {
    const p = join(homedir(), '.config', 'opencode', 'service.json');
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

function resolveBaseUrl() {
  if (process.env.OPENCODE_URL) return process.env.OPENCODE_URL.replace(/\/$/, '');
  try {
    const raw = execFileSync('opencode', ['api', 'get', '/api/info'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    const info = JSON.parse(raw);
    const local = (info.urls ?? []).find((u) => u.startsWith('http://127.0.0.1')) || info.urls?.[0];
    if (local) return local.replace(/\/$/, '');
  } catch {
    // fall through
  }
  return 'http://127.0.0.1:4096';
}

function resolveAuthHeader() {
  if (process.env.OPENCODE_AUTH) return process.env.OPENCODE_AUTH;
  const cfg = readServiceConfig();
  const password = cfg?.password;
  if (!password) return null;
  const token = Buffer.from(`opencode:${password}`).toString('base64');
  return `Basic ${token}`;
}

async function request(baseUrl, authHeader, path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers ?? {})
  };
  if (authHeader) headers.Authorization = authHeader;
  const res = await fetch(`${baseUrl}${path}`, { ...options, headers });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} ${res.statusText} for ${path}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function createOpencodeClient() {
  const baseUrl = resolveBaseUrl();
  const authHeader = resolveAuthHeader();
  const unwrap = (res) => (res && typeof res === 'object' && 'data' in res && !Array.isArray(res) ? res.data : res);
  return {
    baseUrl,
    getInfo: async () => unwrap(await request(baseUrl, authHeader, '/api/info')),
    getModels: async () => unwrap(await request(baseUrl, authHeader, '/api/model')),
    createSession: async (body = {}) => unwrap(await request(baseUrl, authHeader, '/api/session', {
      method: 'POST',
      body: JSON.stringify(body)
    })),
    promptSession: async (sessionID, body) => unwrap(await request(baseUrl, authHeader, `/api/session/${encodeURIComponent(sessionID)}/prompt`, {
      method: 'POST',
      body: JSON.stringify(body)
    })),
    setSessionModel: async (sessionID, model) => unwrap(await request(baseUrl, authHeader, `/api/session/${encodeURIComponent(sessionID)}/model`, {
      method: 'POST',
      body: JSON.stringify({ model })
    })),
    getMessages: async (sessionID) => unwrap(await request(baseUrl, authHeader, `/api/session/${encodeURIComponent(sessionID)}/message`))
  };
}
