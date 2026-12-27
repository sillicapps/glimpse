// glimpse accounts: Cloudflare Worker + D1 (bind the database as DB).
// It never receives passwords, usernames or readable pages: the browser hashes/encrypts them first.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
};
const MAX = 6_000_000, CHUNK = 900_000, MONTH = 30 * 864e5;
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store" } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const isHex = s => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);
const isBlob = s => typeof s === "string" && s.length > 0 && s.length < 300;

let ready;
const setup = db => ready ??= db.batch([
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, auth TEXT, wrapped TEXT, rec_auth TEXT, rec_wrapped TEXT, version INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, locked INTEGER DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user TEXT, expires INTEGER)",
  "CREATE TABLE IF NOT EXISTS chunks(user TEXT, n INTEGER, data TEXT, PRIMARY KEY(user, n))",
].map(q => db.prepare(q))).catch(e => { ready = null; throw e; });

async function newSession(db, user) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()),
    db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").bind(await sha(token), user, Date.now() + MONTH),
  ]);
  return token;
}

// Check a password-derived or recovery-derived key; lock for 15 minutes after 10 misses.
async function verify(db, id, key, column) {
  const u = await db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (u && u.locked > Date.now()) return { error: json({ error: "Too many tries. Wait 15 minutes." }, 429) };
  if (u && u[column] === await sha(key)) {
    await db.prepare("UPDATE users SET fails = 0 WHERE id = ?").bind(id).run();
    return { u };
  }
  if (u) await db.prepare("UPDATE users SET fails = CASE WHEN fails >= 9 THEN 0 ELSE fails + 1 END, locked = CASE WHEN fails >= 9 THEN ? ELSE locked END WHERE id = ?")
    .bind(Date.now() + 9e5, id).run();
  return { error: json({ error: "That username or password isn't right." }, 401) };
}

export default {
  async fetch(req, env) {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const db = env.DB, path = new URL(req.url).pathname, route = req.method + " " + path;
    if (!db) return json({ error: "Database not connected: add a D1 binding named DB to this Worker, then deploy." }, 500);
    try {
      await setup(db);
      let body = {};
      if (req.method === "POST" || req.method === "PUT") {
        const text = await req.text();
        if (text.length > MAX + 1000) return json({ error: "Your page is too big for cloud save. Use smaller images." }, 413);
        body = JSON.parse(text || "{}") ?? {};
      }

      if (route === "POST /api/signup") {
        const { user, auth, wrapped, recAuth, recWrapped } = body;
        if (![user, auth, recAuth].every(isHex) || ![wrapped, recWrapped].every(isBlob)) return json({ error: "Bad request." }, 400);
        const r = await db.prepare("INSERT OR IGNORE INTO users(id, auth, wrapped, rec_auth, rec_wrapped) VALUES (?, ?, ?, ?, ?)")
          .bind(user, await sha(auth), wrapped, await sha(recAuth), recWrapped).run();
        if (!r.meta.changes) return json({ error: "That username is taken." }, 409);
        return json({ token: await newSession(db, user) });
      }
      if (route === "POST /api/login") {
        if (!isHex(body.user) || !isHex(body.auth)) return json({ error: "Bad request." }, 400);
        const { u, error } = await verify(db, body.user, body.auth, "auth");
        return error ?? json({ token: await newSession(db, u.id), wrapped: u.wrapped });
      }
      if (route === "POST /api/recover") {
        const { user, recAuth, auth, wrapped } = body;
        if (![user, recAuth].every(isHex)) return json({ error: "Bad request." }, 400);
        const { u, error } = await verify(db, user, recAuth, "rec_auth");
        if (error) return error;
        if (!auth) return json({ recWrapped: u.rec_wrapped });
        if (!isHex(auth) || !isBlob(wrapped)) return json({ error: "Bad request." }, 400);
        await db.batch([
          db.prepare("UPDATE users SET auth = ?, wrapped = ? WHERE id = ?").bind(await sha(auth), wrapped, u.id),
          db.prepare("DELETE FROM sessions WHERE user = ?").bind(u.id),
        ]);
        return json({ token: await newSession(db, u.id) });
      }

      // everything below needs a signed-in session
      const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
      const s = await db.prepare("SELECT user FROM sessions WHERE token = ? AND expires > ?").bind(await sha(token), Date.now()).first();
      if (!s) return json({ error: "Please sign in again." }, 401);
      const id = s.user;

      if (route === "GET /api/project") {
        const [v, rows] = await db.batch([
          db.prepare("SELECT version FROM users WHERE id = ?").bind(id),
          db.prepare("SELECT data FROM chunks WHERE user = ? ORDER BY n").bind(id),
        ]);
        return json({ version: v.results[0].version, data: rows.results.map(r => r.data).join("") });
      }
      if (route === "PUT /api/project") {
        const { data, version } = body;
        if (typeof data !== "string" || !data || data.length > MAX) return json({ error: "Your page is too big for cloud save." }, 413);
        const now = (await db.prepare("SELECT version FROM users WHERE id = ?").bind(id).first()).version;
        if (version !== now) return json({ error: "The cloud has a newer copy.", version: now }, 409);
        const q = [db.prepare("DELETE FROM chunks WHERE user = ?").bind(id)];
        for (let i = 0; i * CHUNK < data.length; i++) q.push(db.prepare("INSERT INTO chunks VALUES (?, ?, ?)").bind(id, i, data.slice(i * CHUNK, (i + 1) * CHUNK)));
        q.push(db.prepare("UPDATE users SET version = ? WHERE id = ?").bind(now + 1, id));
        await db.batch(q);
        return json({ version: now + 1 });
      }
      if (route === "POST /api/logout") {
        await db.prepare("DELETE FROM sessions WHERE token = ?").bind(await sha(token)).run();
        return json({ ok: true });
      }
      if (route === "DELETE /api/account") {
        await db.batch(["DELETE FROM chunks WHERE user = ?", "DELETE FROM sessions WHERE user = ?", "DELETE FROM users WHERE id = ?"].map(q => db.prepare(q).bind(id)));
        return json({ ok: true });
      }
      return json({ error: "Not found." }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: "Something went wrong on the server." }, 500);
    }
  },
};
