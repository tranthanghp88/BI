const { cloudConfig } = require('../src/cloud-config');
const { verifyCell } = require('../src/ai-verification');
const used = new Map();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const key = process.env.BI_GEMINI_API_KEY;
  const model = process.env.BI_GEMINI_MODEL;
  const enabled = Boolean(key && /^gemini-[a-z0-9.-]+$/i.test(model || '') &&
    process.env.BI_SUPABASE_URL && process.env.BI_SUPABASE_PUBLISHABLE_KEY);
  if (req.method === 'GET') return res.status(200).json({ enabled });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!enabled) return res.status(503).json({ error: 'Verification disabled' });
  const token = req.headers.authorization;
  if (!/^Bearer [A-Za-z0-9_.-]+$/.test(token || '') || token.length > 5000) return res.status(401).json({ error: 'Sign in required' });
  const body = req.body;
  if (body?.consent !== true || typeof body.image !== 'string' || body.image.length > 500030) {
    return res.status(400).json({ error: 'Invalid cell request' });
  }
  try {
    const config = cloudConfig();
    const response = await fetch(config.url + '/auth/v1/user', {
      headers: { apikey: config.publishableKey, Authorization: token }, signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return res.status(401).json({ error: 'Sign in required' });
    const user = await response.json();
    if (typeof user.id !== 'string' || !/^[\w-]+@bi\.skst\.vercel\.app$/i.test(user.email || '')) {
      return res.status(403).json({ error: 'BI account required' });
    }
    const now = Date.now();
    for (const [id, counter] of used) if (counter.until <= now) used.delete(id);
    const counter = used.get(user.id) || { count: 0, until: now + 60000 };
    if (counter.count >= 5) return res.status(429).json({ error: 'Try again later' });
    counter.count++;
    used.set(user.id, counter);
    const result = await verifyCell(body, key, model);
    return res.status(200).json(result);
  } catch {
    return res.status(502).json({ error: 'Verification unavailable' });
  }
};
