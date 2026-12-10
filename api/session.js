// GET /api/session
// Resumes a remembered login: checks the token, checks the user still exists
// in the database, and returns a renewed token plus the latest data.
//   ?data=0  -> renew the token only (no data in the response)
// Requires  Authorization: Bearer <token>
import { getState } from '../lib/db.js';
import { verifyRequest, issueToken } from '../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'method not allowed' });
  }
  const session = verifyRequest(req);
  if (!session) return res.status(401).json({ error: 'unauthorized' });

  try {
    const state = await getState();
    const users = state?.data?.users || [];
    let user = users.find(x => String(x.username).toUpperCase() === session.u);
    // Bootstrap admin stays valid only while the database has no users
    if (!user && !users.length && session.r === 'master') {
      user = { id: 'bootstrap', username: session.u, role: 'master', createdAt: Date.now() };
    }
    if (!user) return res.status(401).json({ error: 'user no longer exists' });

    const wantData = new URL(req.url, 'http://x').searchParams.get('data') !== '0';
    const { password, ...safeUser } = user;
    return res.status(200).json({
      token: issueToken(user),
      user: safeUser,
      data: wantData && state ? { ...state.data, savedAt: state.saved_at, version: Number(state.version) } : null,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
