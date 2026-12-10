// POST /api/login  { username, password }
// Checks the user list stored in the database. While the database is empty,
// only BOOTSTRAP_USER / BOOTSTRAP_PASSWORD (env vars) can sign in.
// Returns { token, user, data } where data is the latest saved document or null.
import { getState } from '../lib/db.js';
import { issueToken, safeEqual, readJson } from '../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method not allowed' });
  }
  try {
    const { username, password } = await readJson(req);
    const u = String(username || '').trim().toUpperCase();
    const state = await getState();
    const users = state?.data?.users || [];

    let user = null;
    if (users.length) {
      const found = users.find(x => String(x.username).toUpperCase() === u);
      if (found && safeEqual(found.password, password)) user = found;
    } else if (
      process.env.BOOTSTRAP_USER && process.env.BOOTSTRAP_PASSWORD &&
      u === process.env.BOOTSTRAP_USER.toUpperCase() &&
      safeEqual(password, process.env.BOOTSTRAP_PASSWORD)
    ) {
      user = { id: 'bootstrap', username: u, password: process.env.BOOTSTRAP_PASSWORD, role: 'master', createdAt: Date.now() };
    }

    if (!user) return res.status(401).json({ error: 'invalid credentials' });
    return res.status(200).json({
      token: issueToken(user),
      user,
      data: state ? { ...state.data, savedAt: state.saved_at, version: Number(state.version) } : null,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
