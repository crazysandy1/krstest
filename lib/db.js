// Postgres connection (Neon via Vercel Storage sets DATABASE_URL / POSTGRES_URL).
import pg from 'pg';

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const isLocal = /localhost|127\.0\.0\.1/.test(connectionString || '');

let pool;
let ready;

export function db() {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  if (!pool) {
    pool = new pg.Pool({
      connectionString,
      ssl: isLocal ? false : { rejectUnauthorized: false },
      max: 3,
    });
  }
  return pool;
}

// Creates tables on first use.
//   app_state      one row (id = 1) with the latest full JSON document
//   app_snapshots  one permanent copy per hour (history)
export async function ensureSchema() {
  if (!ready) {
    ready = db().query(`
      CREATE TABLE IF NOT EXISTS app_state (
        id        INT PRIMARY KEY,
        data      JSONB NOT NULL,
        saved_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        saved_by  TEXT
      );
      ALTER TABLE app_state ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 1;
      CREATE TABLE IF NOT EXISTS app_snapshots (
        hour      TEXT PRIMARY KEY,
        data      JSONB NOT NULL,
        saved_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        saved_by  TEXT
      );
    `).catch(e => { ready = null; throw e; });
  }
  return ready;
}

export async function getState() {
  await ensureSchema();
  const { rows } = await db().query('SELECT data, saved_at, version FROM app_state WHERE id = 1');
  return rows[0] || null;
}

export async function getVersion() {
  await ensureSchema();
  const { rows } = await db().query('SELECT version, saved_at FROM app_state WHERE id = 1');
  return rows[0] || null;
}

// Saves only if baseVersion matches the stored version (optimistic locking).
// Returns { ok: true, version, savedAt } or { ok: false, current: {data, version, saved_at} }.
export async function saveState(data, user, baseVersion) {
  await ensureSchema();
  const json = JSON.stringify(data);
  const hour = new Date().toISOString().slice(0, 13); // e.g. 2026-12-10T16
  const client = await db().connect();
  try {
    await client.query('BEGIN');
    const { rows: cur } = await client.query('SELECT data, saved_at, version FROM app_state WHERE id = 1 FOR UPDATE');
    const current = cur[0] || null;
    const currentVersion = current ? Number(current.version) : 0;
    if (baseVersion != null && Number(baseVersion) !== currentVersion) {
      await client.query('ROLLBACK');
      return { ok: false, current };
    }
    const { rows } = await client.query(
      `INSERT INTO app_state (id, data, saved_at, saved_by, version) VALUES (1, $1, now(), $2, 1)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, saved_at = now(), saved_by = EXCLUDED.saved_by,
         version = app_state.version + 1
       RETURNING saved_at, version`,
      [json, user]
    );
    await client.query(
      `INSERT INTO app_snapshots (hour, data, saved_by) VALUES ($1, $2, $3)
       ON CONFLICT (hour) DO UPDATE SET data = EXCLUDED.data, saved_at = now(), saved_by = EXCLUDED.saved_by`,
      [hour, json, user]
    );
    await client.query('COMMIT');
    return { ok: true, version: Number(rows[0].version), savedAt: rows[0].saved_at };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
