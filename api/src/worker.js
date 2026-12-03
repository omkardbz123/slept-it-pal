/* Split It Pal API: Cloudflare Worker + D1.
   Verifies Google sign-in on the server, stores trips in D1 and enforces admin rules. */

const KINDS = { members: 'member', expenses: 'expense', payments: 'payment' };
const SESSION_DAYS = 60;
const MAX_BODY = 2 * 1024 * 1024;

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(req, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      const status = e.status || 500;
      return json({ error: status === 500 ? 'Server error' : e.message }, status, cors);
    }
  },
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}
function fail(status, message) { const e = new Error(message); e.status = status; throw e; }
const now = () => Date.now();

async function route(req, env) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  if (!parts.length) return json({ ok: true, app: 'splititpal-api' });

  if (parts[0] === 'auth' && parts.length === 1) {
    if (req.method === 'POST') return signIn(req, env);
    if (req.method === 'DELETE') {
      const token = bearer(req);
      if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
      return json({ ok: true });
    }
  }

  const user = await authed(req, env);
  if (parts[0] === 'trips') {
    if (parts.length === 1 && req.method === 'GET') return listTrips(env, user);
    const id = parts[1];
    if (!/^[a-z0-9]{1,40}$/i.test(id || '')) fail(400, 'Bad trip id');
    if (parts.length === 2 && req.method === 'GET') return getTrip(env, user, id, url.searchParams.get('rev'));
    if (parts.length === 2 && req.method === 'PUT') return putTrip(req, env, user, id);
    if (parts.length === 3 && parts[2] === 'join' && req.method === 'POST') return joinTrip(env, user, id);
    if (parts.length === 3 && parts[2] === 'access' && req.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM access WHERE trip_id = ? AND email = ?').bind(id, user.email).run();
      return json({ ok: true });
    }
  }
  fail(404, 'Not found');
}

// ------------------------------------------------------------------ auth
const bearer = (req) => (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();

async function authed(req, env) {
  const token = bearer(req);
  if (!token) fail(401, 'Sign in required');
  const row = await env.DB.prepare('SELECT email, name, picture, expires_at FROM sessions WHERE token = ?').bind(token).first();
  if (!row || row.expires_at < now()) fail(401, 'Session expired. Sign in again.');
  return { email: row.email, name: row.name, picture: row.picture };
}

async function signIn(req, env) {
  const body = await req.json().catch(() => ({}));
  // DEV_INSECURE_AUTH is only ever set on the command line for local tests, never in wrangler.toml.
  const claims = env.DEV_INSECURE_AUTH === 'yes'
    ? JSON.parse(new TextDecoder().decode(b64urlBytes(String(body.credential).split('.')[1])))
    : await verifyGoogle(String(body.credential || ''), env.GOOGLE_CLIENT_ID);
  const email = String(claims.email).toLowerCase();
  const token = randomToken();
  const expires = now() + SESSION_DAYS * 86400000;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
    env.DB.prepare('INSERT INTO sessions (token, email, name, picture, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(token, email, String(claims.name || email).slice(0, 60), String(claims.picture || '').slice(0, 400), expires),
  ]);
  return json({ token, email, name: claims.name || email, picture: claims.picture || '', expiresAt: expires });
}

function randomToken() {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

let jwks = { keys: null, until: 0 };
async function googleKeys() {
  if (jwks.keys && Date.now() < jwks.until) return jwks.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) fail(503, 'Could not reach Google');
  const j = await r.json();
  jwks = { keys: j.keys, until: Date.now() + 3600000 };
  return j.keys;
}
function b64urlBytes(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function verifyGoogle(token, clientId) {
  const parts = token.split('.');
  if (parts.length !== 3) fail(401, 'Invalid Google token');
  let header, claims;
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(b64urlBytes(parts[1])));
  } catch (e) { fail(401, 'Invalid Google token'); }
  if (header.alg !== 'RS256') fail(401, 'Invalid Google token');
  const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk) fail(401, 'Invalid Google token');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) fail(401, 'Invalid Google token');
  if (claims.aud !== clientId) fail(401, 'Token is for another app');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) fail(401, 'Invalid issuer');
  if (!claims.exp || claims.exp * 1000 < now()) fail(401, 'Google token expired. Sign in again.');
  if (!claims.email || claims.email_verified === false) fail(401, 'Google account has no verified email');
  return claims;
}

// ----------------------------------------------------------------- trips
const superAdmins = (env) => (env.SUPER_ADMINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const parse = (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } };

async function hasAccess(env, id, email) {
  return !!(await env.DB.prepare('SELECT 1 FROM access WHERE trip_id = ? AND email = ?').bind(id, email).first());
}

async function loadTrip(env, id) {
  const t = await env.DB.prepare('SELECT * FROM trips WHERE id = ?').bind(id).first();
  if (!t) return null;
  const [items, logs, access] = await env.DB.batch([
    env.DB.prepare('SELECT kind, data, created_by FROM items WHERE trip_id = ?').bind(id),
    env.DB.prepare('SELECT data, email FROM logs WHERE trip_id = ? ORDER BY at').bind(id),
    env.DB.prepare('SELECT email, name, joined_at FROM access WHERE trip_id = ? ORDER BY joined_at').bind(id),
  ]);
  const doc = {
    id: t.id, name: t.name, emoji: t.emoji, createdAt: t.created_at, metaAt: t.meta_at, createdBy: t.created_by,
    admins: parse(t.admins, []), adminsAt: t.admins_at, rev: t.rev,
    members: [], expenses: [], payments: [], log: [], access: access.results,
  };
  for (const r of items.results) {
    const rec = parse(r.data, null);
    if (!rec) continue;
    rec.addedBy = r.created_by;
    if (r.kind === 'member') doc.members.push(rec);
    else if (r.kind === 'expense') doc.expenses.push(rec);
    else if (r.kind === 'payment') doc.payments.push(rec);
  }
  for (const r of logs.results) {
    const l = parse(r.data, null);
    if (l) { l.e = r.email; doc.log.push(l); }
  }
  return doc;
}

async function listTrips(env, user) {
  const rows = await env.DB.prepare('SELECT trip_id FROM access WHERE email = ?').bind(user.email).all();
  const trips = [];
  for (const r of rows.results.slice(0, 50)) {
    const t = await loadTrip(env, r.trip_id);
    if (t) trips.push(t);
  }
  return json({ trips, user });
}

async function getTrip(env, user, id, rev) {
  const t = await env.DB.prepare('SELECT rev FROM trips WHERE id = ?').bind(id).first();
  if (!t) fail(404, 'Trip not found');
  if (!(await hasAccess(env, id, user.email))) fail(403, 'Open the trip link to join this trip');
  if (rev !== null && Number(rev) === t.rev) return json({ unchanged: true, rev: t.rev });
  return json({ trip: await loadTrip(env, id) });
}

async function joinTrip(env, user, id) {
  const t = await env.DB.prepare('SELECT id FROM trips WHERE id = ?').bind(id).first();
  if (!t) fail(404, 'Trip not found. Ask a friend to share the link again.');
  await env.DB.prepare('INSERT OR IGNORE INTO access (trip_id, email, name, joined_at) VALUES (?, ?, ?, ?)').bind(id, user.email, user.name, now()).run();
  return json({ trip: await loadTrip(env, id) });
}

/** Merge a client's copy into D1. Newest edit wins, but only where the user is allowed to change it. */
async function putTrip(req, env, user, id) {
  const raw = await req.text();
  if (raw.length > MAX_BODY) fail(413, 'Trip too large');
  const inc = (parse(raw, {}) || {}).trip;
  if (!inc || inc.id !== id) fail(400, 'Bad trip');
  const E = user.email;
  const t0 = now();
  let trip = await env.DB.prepare('SELECT * FROM trips WHERE id = ?').bind(id).first();
  const stmts = [];
  let rejected = 0;

  if (!trip) {
    const admins = [E];
    stmts.push(env.DB.prepare('INSERT INTO trips (id, name, emoji, created_by, created_at, meta_at, admins, admins_at, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)')
      .bind(id, String(inc.name || 'Trip').slice(0, 40), String(inc.emoji || '').slice(0, 8), E, Number(inc.createdAt) || t0, Number(inc.metaAt) || t0, JSON.stringify(admins), t0));
    trip = { id, created_by: E, admins: JSON.stringify(admins), admins_at: t0, meta_at: Number(inc.metaAt) || t0, rev: 0 };
  }
  const admins = parse(trip.admins, []);
  const isAdmin = superAdmins(env).includes(E) || admins.includes(E);
  const rev = trip.rev + 1;
  stmts.push(env.DB.prepare('INSERT OR IGNORE INTO access (trip_id, email, name, joined_at) VALUES (?, ?, ?, ?)').bind(id, E, user.name, t0));

  if (Number(inc.metaAt) > trip.meta_at) {
    if (isAdmin) stmts.push(env.DB.prepare('UPDATE trips SET name = ?, emoji = ?, meta_at = ? WHERE id = ?').bind(String(inc.name || 'Trip').slice(0, 40), String(inc.emoji || '').slice(0, 8), Number(inc.metaAt), id));
    else rejected++;
  }
  if (Number(inc.adminsAt) > trip.admins_at && Array.isArray(inc.admins)) {
    if (isAdmin) {
      const list = Array.from(new Set(inc.admins.map((e) => String(e).toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+$/.test(e)))).slice(0, 50);
      stmts.push(env.DB.prepare('UPDATE trips SET admins = ?, admins_at = ? WHERE id = ?').bind(JSON.stringify(list), Number(inc.adminsAt), id));
    } else rejected++;
  }

  const existing = await env.DB.prepare('SELECT kind, id, data, updated_at, created_by FROM items WHERE trip_id = ?').bind(id).all();
  const have = new Map(existing.results.map((r) => [`${r.kind}:${r.id}`, r]));
  // Which member each Google account is linked to: one person per account.
  const linkedTo = new Map();
  for (const r of existing.results) {
    if (r.kind !== 'member') continue;
    const d = parse(r.data, {});
    if (d.gEmail && !d.deleted) linkedTo.set(String(d.gEmail).toLowerCase(), r.id);
  }
  for (const [key, kind] of Object.entries(KINDS)) {
    for (const it of Array.isArray(inc[key]) ? inc[key].slice(0, 5000) : []) {
      if (!it || !/^[a-z0-9]{1,40}$/i.test(it.id || '')) continue;
      const updated = Number(it.updatedAt) || 0;
      const row = have.get(`${kind}:${it.id}`);
      const rec = { ...it };
      delete rec.addedBy;
      const data = JSON.stringify(rec);
      if (data.length > 20000) continue;
      if (!row) {
        if (kind === 'member' && rec.gEmail && String(rec.gEmail).toLowerCase() !== E && !isAdmin) { rec.gEmail = ''; rec.gPic = ''; }
        stmts.push(env.DB.prepare('INSERT INTO items (trip_id, kind, id, data, updated_at, created_by, rev) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, kind, it.id, JSON.stringify(rec), updated, E, rev));
        continue;
      }
      if (updated <= row.updated_at) continue;
      if (!allowed(kind, row, rec, E, isAdmin)) { rejected++; continue; }
      if (kind === 'member') {
        const g = String(rec.gEmail || '').toLowerCase();
        const other = g && linkedTo.get(g);
        if (other && other !== it.id && !rec.deleted) { rejected++; continue; } // that Gmail already belongs to another name
        if (g) linkedTo.set(g, it.id);
      }
      stmts.push(env.DB.prepare('UPDATE items SET data = ?, updated_at = ?, rev = ? WHERE trip_id = ? AND kind = ? AND id = ?').bind(data, updated, rev, id, kind, it.id));
    }
  }

  const logIds = new Set((await env.DB.prepare('SELECT id FROM logs WHERE trip_id = ?').bind(id).all()).results.map((r) => r.id));
  for (const l of Array.isArray(inc.log) ? inc.log.slice(-3000) : []) {
    if (!l || !/^[a-z0-9]{1,40}$/i.test(l.id || '') || logIds.has(l.id)) continue;
    const e = String(l.e || '').toLowerCase();
    if (e && e !== E) continue; // only your own entries; others push theirs
    const rec = { ...l, e: E };
    const data = JSON.stringify(rec);
    if (data.length > 4000) continue;
    stmts.push(env.DB.prepare('INSERT OR IGNORE INTO logs (trip_id, id, at, email, data, rev) VALUES (?, ?, ?, ?, ?, ?)').bind(id, l.id, Number(l.at) || t0, E, data, rev));
  }

  stmts.push(env.DB.prepare('UPDATE trips SET rev = ? WHERE id = ?').bind(rev, id));
  for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  return json({ trip: await loadTrip(env, id), rejected });
}

function allowed(kind, row, rec, E, isAdmin) {
  if (isAdmin) return true;
  if (kind !== 'member') return row.created_by === E; // expenses and payments: only whoever added them
  const old = parse(row.data, {});
  const oldG = String(old.gEmail || '').toLowerCase();
  const newG = String(rec.gEmail || '').toLowerCase();
  if (rec.deleted) return false; // only admins remove people
  if (newG !== oldG && newG !== E) return false; // only admins link someone else's Gmail
  if (row.created_by === E && oldG !== E && oldG) return false; // you added them, but they're linked to someone else now
  if (row.created_by === E) return true;
  {
    if (oldG === E) return newG === E; // your own profile
    if (!oldG && newG === E) return true; // claiming your name
  }
  return false;
}
