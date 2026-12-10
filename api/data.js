// GET  /api/data            -> latest document  { ...data, savedAt, version }
// GET  /api/data?since=N    -> 204 if version is still N, else the latest document
// POST /api/data            -> body { data, baseVersion }
//                              200 { ok, version, savedAt }
//                              409 { conflict: true, current: {...data, savedAt, version} } when someone saved first
// Requires  Authorization: Bearer <token from /api/login>
import { getState, getVersion, saveState } from '../lib/db.js';
import { verifyRequest, readJson } from '../lib/auth.js';

const pack = s => ({ ...s.data, savedAt: s.saved_at, version: Number(s.version) });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifyRequest(req);
  if (!session) return res.status(401).json({ error: 'unauthorized' });

  try {
    if (req.method === 'GET') {
      const since = new URL(req.url, 'http://x').searchParams.get('since');
      if (since != null) {
        const v = await getVersion();
        if (v && String(v.version) === since) return res.status(204).end();
      }
      const state = await getState();
      if (!state) return res.status(404).json({ error: 'no data yet' });
      return res.status(200).json(pack(state));
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      // Accept { data, baseVersion } or a bare document (backup restore via API)
      const data = body && body.data && Array.isArray(body.data.tenders) ? body.data : body;
      const baseVersion = body && body.data ? body.baseVersion : undefined;
      if (!data || !Array.isArray(data.tenders) || !Array.isArray(data.lois) || !Array.isArray(data.bgs)) {
        return res.status(400).json({ error: 'invalid payload' });
      }
      if (!Array.isArray(data.users) || !data.users.length) {
        return res.status(400).json({ error: 'payload must include at least one user' });
      }
      delete data.savedAt; delete data.version;
      const r = await saveState(data, session.u, baseVersion);
      if (!r.ok) return res.status(409).json({ conflict: true, current: r.current ? pack(r.current) : null });
      return res.status(200).json({ ok: true, version: r.version, savedAt: r.savedAt });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
