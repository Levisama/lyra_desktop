import './styles.css';
import { getCurrentWindow } from '@tauri-apps/api/window';

const messagesEl = document.getElementById('messages');
const inputEl = document.getElementById('input');
const sendBtn = document.getElementById('sendBtn');
const statusEl = document.getElementById('status');
const modelBadge = document.getElementById('modelBadge');
const halo = document.getElementById('halo');
const closeBtn = document.getElementById('closeBtn');
const minBtn = document.getElementById('minBtn');
const maxBtn = document.getElementById('maxBtn');

const DAEMON = import.meta.env.VITE_LYRA_DAEMON || 'http://127.0.0.1:8787';
let sessionId = null;
let busy = false;

function addMessage(role, text) {
  const wrap = document.createElement('div');
  wrap.className = `msg ${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;
  wrap.appendChild(bubble);
  messagesEl.appendChild(wrap);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return bubble;
}

function setBusy(value) {
  busy = value;
  sendBtn.disabled = value;
  halo?.classList?.toggle('thinking', value);
  statusEl.textContent = value ? 'Pensando...' : 'Conectado a OpenCode';
}

async function api(path, options = {}) {
  const res = await fetch(`${DAEMON}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function init() {
  try {
    const health = await api('/health');
    statusEl.textContent = 'Conectado a OpenCode';
    modelBadge.textContent = `modelo: ${health.model || 'automático'}`;
    const session = await api('/session', { method: 'POST', body: JSON.stringify({ title: 'Lyra Desktop' }) });
    sessionId = session.id;
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
  }
}

async function send() {
  const text = inputEl.value.trim();
  if (!text || busy) return;
  addMessage('user', text);
  inputEl.value = '';
  setBusy(true);
  const assistantBubble = addMessage('assistant', '...');
  try {
    const result = await api('/prompt', {
      method: 'POST',
      body: JSON.stringify({ sessionId, text })
    });
    assistantBubble.textContent = result.text || '(sin respuesta)';
    if (result.model) modelBadge.textContent = `modelo: ${result.model}`;
  } catch (err) {
    assistantBubble.textContent = `Error: ${err.message}`;
    statusEl.textContent = 'Error al consultar OpenCode';
  } finally {
    setBusy(false);
  }
}

sendBtn.addEventListener('click', send);
async function minimizeWindow() {
  try {
    const win = getCurrentWindow();
    await win.minimize();
  } catch (err) {
    console.error('minimize failed', err);
  }
}

inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
  if (e.key === 'Escape') { e.preventDefault(); minimizeWindow(); }
});

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.preventDefault(); minimizeWindow(); }
});

async function closeWindow() {
  try { await getCurrentWindow().close(); } catch (err) { console.error('close failed', err); }
}

closeBtn?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); closeWindow(); });
minBtn?.addEventListener('click', async (e) => { e.preventDefault(); e.stopPropagation(); minimizeWindow(); });
maxBtn?.addEventListener('click', async (e) => {
  e.preventDefault(); e.stopPropagation();
  try {
    const win = getCurrentWindow();
    const maximized = await win.isMaximized();
    if (maximized) await win.unmaximize(); else await win.maximize();
  } catch (err) { console.error('maximize failed', err); }
});

init().then(() => inputEl.focus()).catch(() => inputEl.focus());
