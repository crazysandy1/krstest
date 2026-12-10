// GET  /api/data  -> latest saved document
// POST /api/data  -> replace the latest document (also kept as hourly snapshot)
// Requires  Authorization: Bearer <token from /api/login>
import { getState, saveState } from '../lib/db.js';
import { verifyRequest, readJson } from '../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = verifyRequest(req);
  if (!session) return res.status(401).json({ error: 'unauthorized' });

  try {
    if (req.method === 'GET') {
      const state = await getState();
      if (!state) return res.status(404).json({ error: 'no data yet' });
      return res.status(200).json({ ...state.data, savedAt: state.saved_at });
    }
    if (req.method === 'POST') {
      const data = await readJson(req);
      if (!data || !Array.isArray(data.tenders) || !Array.isArray(data.lois) || !Array.isArray(data.bgs)) {
        return res.status(400).json({ error: 'invalid payload' });
      }
      if (!Array.isArray(data.users) || !data.users.length) {
        return res.status(400).json({ error: 'payload must include at least one user' });
      }
      const savedAt = await saveState(data, session.u);
      return res.status(200).json({ ok: true, savedAt });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
