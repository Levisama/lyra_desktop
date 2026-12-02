import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const DB_PATH = process.env.LYRA_DB || join(homedir(), '.local', 'share', 'lyra', 'lyra.db');

function now() { return Date.now(); }

export function createStore() {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      opencode_session_id TEXT,
      title TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      status TEXT DEFAULT 'active'
    );
    CREATE TABLE IF NOT EXISTS messages_meta (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT,
      role TEXT,
      model TEXT,
      latency_ms INTEGER,
      fallback_from TEXT,
      fallback_to TEXT,
      ok INTEGER,
      error TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS model_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT,
      from_model TEXT,
      to_model TEXT,
      reason TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT,
      message_meta_id INTEGER,
      rating TEXT,
      note TEXT,
      created_at INTEGER NOT NULL
    );
  `);

  const upsertSession = db.prepare(`
    INSERT INTO sessions (id, opencode_session_id, title, created_at, updated_at, status)
    VALUES (?, ?, ?, ?, ?, 'active')
    ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, title=COALESCE(excluded.title,title), opencode_session_id=COALESCE(excluded.opencode_session_id,opencode_session_id)
  `);
  const insertMsg = db.prepare(`
    INSERT INTO messages_meta (session_id, role, model, latency_ms, fallback_from, fallback_to, ok, error, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertEvent = db.prepare(`
    INSERT INTO model_events (session_id, from_model, to_model, reason, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertFeedback = db.prepare(`
    INSERT INTO feedback (session_id, message_meta_id, rating, note, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  return {
    path: DB_PATH,
    saveSession({ id, opencodeSessionId, title }) {
      const t = now();
      upsertSession.run(id, opencodeSessionId || null, title || null, t, t);
    },
    logMessage(meta) {
      insertMsg.run(
        meta.sessionId || null,
        meta.role || null,
        meta.model || null,
        meta.latencyMs ?? null,
        meta.fallbackFrom || null,
        meta.fallbackTo || null,
        meta.ok ? 1 : 0,
        meta.error || null,
        now()
      );
    },
    logModelEvent({ sessionId, fromModel, toModel, reason }) {
      insertEvent.run(sessionId || null, fromModel || null, toModel || null, reason || null, now());
    },
    addFeedback({ sessionId, messageMetaId, rating, note }) {
      insertFeedback.run(sessionId || null, messageMetaId ?? null, rating || null, note || null, now());
    },
    stats() {
      const totals = db.prepare(`SELECT COUNT(*) as messages, SUM(CASE WHEN ok=1 THEN 1 ELSE 0 END) as ok, SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) as errors FROM messages_meta`).get();
      const fallbacks = db.prepare(`SELECT COUNT(*) as count FROM model_events`).get();
      return { totals, fallbacks };
    },
    close() { db.close(); }
  };
}
