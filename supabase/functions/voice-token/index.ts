// Mints a short-lived ElevenLabs WebRTC conversation token so the browser can
// start a voice conversation WITHOUT ever seeing the API key. The key and the
// agent id live only in Supabase Edge Function secrets, server-side. The
// browser gets back a single throwaway token and nothing else.
//
// This replaces the old Netlify function (netlify/functions/eleven-token.mjs),
// which stopped working when the site moved to GitHub Pages.
//
// Secrets (Supabase dashboard → Edge Functions → Secrets):
//   ELEVENLABS_API_KEY   — your secret xi-api-key
//   ELEVENLABS_AGENT_ID  — the agent to talk to (not secret, but kept here too)
//
// JWT verification is off for this function (see supabase/config.toml): the
// site calls it as a plain public GET, and the checks below do the gatekeeping.

// Only LiftSpot's own pages get a token. Browsers send Origin on cross-site
// requests (and Referer as a fallback). A script can fake these, so this stops
// casual reuse, not a determined attacker. The real ceiling is on the
// ElevenLabs agent itself: auth on, this site's hostname allowlisted, 3 calls
// at once, 100 a day, 5 minutes each.
const ALLOWED_HOSTS = /^(selinmutlu06\.github\.io|localhost|127\.0\.0\.1)$/;

function allowedOrigin(req: Request): string | null {
  for (const h of ['origin', 'referer']) {
    const v = req.headers.get(h);
    if (!v) continue;
    try {
      const u = new URL(v);
      return ALLOWED_HOSTS.test(u.hostname) ? u.origin : null;
    } catch {
      return null;
    }
  }
  return null;
}

// Per-visitor limit: 6 tokens per IP per 10 minutes. It lives in memory, so it
// resets whenever Supabase starts a fresh instance; it slows down a loop, and
// the agent's daily cap catches the rest.
const WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 6;
const hits = new Map<string, number[]>();

function overLimit(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  return req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
}

function getEnv(name: string): string | undefined {
  // deno-lint-ignore no-explicit-any
  const g = globalThis as any;
  return g.Deno ? g.Deno.env.get(name) : g.process?.env?.[name];
}

function json(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'vary': 'Origin',
  };
  if (origin) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'GET, OPTIONS';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handler(req: Request): Promise<Response> {
  const origin = allowedOrigin(req);

  if (req.method === 'OPTIONS') {
    return origin ? new Response(null, { status: 204, headers: {
      'access-control-allow-origin': origin,
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-max-age': '86400',
      'vary': 'Origin',
    } }) : new Response(null, { status: 403 });
  }
  if (req.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, origin);
  if (!origin) return json({ error: 'Not allowed.' }, 403, null);
  if (overLimit(clientIp(req))) {
    return json({ error: 'Too many voice sessions. Try again in a few minutes.' }, 429, origin);
  }

  const apiKey = getEnv('ELEVENLABS_API_KEY');
  const agentId = getEnv('ELEVENLABS_AGENT_ID');
  if (!apiKey || !agentId) {
    console.error('Voice token: missing ELEVENLABS_API_KEY or ELEVENLABS_AGENT_ID');
    return json({ error: 'Voice agent is not configured.' }, 500, origin);
  }

  try {
    const url = `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`;
    const res = await fetch(url, { headers: { 'xi-api-key': apiKey } });
    if (!res.ok) {
      console.error('Voice token: ElevenLabs request failed', res.status, await res.text());
      return json({ error: 'Could not start the voice agent.' }, 502, origin);
    }
    const data = await res.json();
    if (!data.token) {
      console.error('Voice token: response had no token');
      return json({ error: 'Could not start the voice agent.' }, 502, origin);
    }
    return json({ token: data.token }, 200, origin);
  } catch (err) {
    console.error('Voice token: request errored', err);
    return json({ error: 'Could not start the voice agent.' }, 502, origin);
  }
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D?.serve) D.serve(handler);
