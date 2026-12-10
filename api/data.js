// Cloud store for the app data, backed by Vercel Blob.
//   GET  /api/data  -> latest saved JSON (404 if nothing saved yet)
//   POST /api/data  -> save JSON as the new latest; keeps one snapshot per hour
// Every request needs header  x-sync-key: <SYNC_KEY env var>.
import { put, list, del } from '@vercel/blob';

const LATEST_PREFIX = 'latest/';
const SNAP_PREFIX = 'snapshots/';

async function findLatest() {
  const { blobs } = await list({ prefix: LATEST_PREFIX });
  blobs.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  return blobs;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.SYNC_KEY || req.headers['x-sync-key'] !== process.env.SYNC_KEY) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  try {
    if (req.method === 'GET') {
      const blobs = await findLatest();
      if (!blobs.length) return res.status(404).json({ error: 'no data yet' });
      const r = await fetch(blobs[0].url, { cache: 'no-store' });
      res.setHeader('Content-Type', 'application/json');
      return res.status(200).send(await r.text());
    }

    if (req.method === 'POST') {
      const data = await readBody(req);
      if (!data || !Array.isArray(data.tenders) || !Array.isArray(data.lois) || !Array.isArray(data.bgs)) {
        return res.status(400).json({ error: 'invalid payload' });
      }
      data.savedAt = data.savedAt || new Date().toISOString();
      const body = JSON.stringify(data);
      const opts = { access: 'public', contentType: 'application/json', addRandomSuffix: true };

      // New latest, then remove older latest blobs.
      const old = await findLatest();
      const saved = await put(`${LATEST_PREFIX}data.json`, body, opts);
      const stale = old.map(b => b.url).filter(u => u !== saved.url);
      if (stale.length) await del(stale);

      // Permanent history: one snapshot per hour.
      const hour = new Date().toISOString().slice(0, 13); // 2026-12-10T16
      const { blobs: snap } = await list({ prefix: `${SNAP_PREFIX}${hour}`, limit: 1 });
      if (!snap.length) await put(`${SNAP_PREFIX}${hour}.json`, body, opts);

      return res.status(200).json({ ok: true, savedAt: data.savedAt });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
