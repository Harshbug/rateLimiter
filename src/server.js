const http = require("node:http");
const os = require("node:os");
const config = require("./config");
const { validateKey, validateCost } = require("./validate");

const stores = { memory: "./stores/memory", naive: "./stores/redisNaive", redis: "./stores/redis" };
const store = require(stores[config.store]);

const MAX_BODY_BYTES = 1024;

// One helper so that every code path ends the response (a path that forgets would leave the client hanging).
function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "X-Served-By": os.hostname(),                    // which replica answered: shows round-robin in action
    ...headers,
  });
  res.end(JSON.stringify(body));
}

// Read the body in chunks, giving up as soon as it exceeds the limit.
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) { done = true; reject(new Error("BODY_TOO_LARGE")); return; }
      chunks.push(chunk);
    });
    req.on("end", () => { if (!done) resolve(Buffer.concat(chunks).toString("utf8")); });
    req.on("error", (e) => { if (!done) reject(e); });
  });
}

async function handleCheck(req, res) {
  let raw;
  try {
    raw = await readBody(req, MAX_BODY_BYTES);
  } catch (err) {
    if (err.message === "BODY_TOO_LARGE") {
      return send(res, 413, { error: "body too large" }, { Connection: "close" });
    }
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return send(res, 400, { error: "body must be valid JSON" });
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return send(res, 400, { error: "body must be a JSON object" });
  }

  const problem = validateKey(parsed.key) || validateCost(parsed.cost, config.capacity);
  if (problem) return send(res, 400, { error: problem });          // rejected before touching the limiter

  const cost = parsed.cost === undefined ? 1 : parsed.cost;
  const result = await store.consume(parsed.key, cost);

  const headers = {
    "X-RateLimit-Limit": String(config.capacity),                  // header values must be strings
    "X-RateLimit-Remaining": String(result.remaining),
  };
  if (result.degraded) headers["X-RateLimit-Degraded"] = "true";   // allowed only because Redis was unreachable

  if (result.allowed) {
    return send(res, 200, { allowed: true, remaining: result.remaining }, headers);
  }

  headers["Retry-After"] = String(result.retryAfterSec);
  return send(res, 429,
    { allowed: false, remaining: result.remaining, retryAfterSec: result.retryAfterSec },
    headers);
}

const server = http.createServer(async (req, res) => {
  if (config.logRequests) {
    const start = process.hrtime.bigint();
    res.on("finish", () => {                                       // one log line per request: the decision is the status
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      console.log(JSON.stringify({ t: new Date().toISOString(), method: req.method, path: req.url, status: res.statusCode, ms: Math.round(ms * 10) / 10 }));
    });
  }
  try {
    if (req.url === "/health") {
      if (req.method !== "GET") return send(res, 405, { error: "method not allowed" }, { Allow: "GET" });
      if (store.ping) {
        try { await store.ping(); }
        catch { return send(res, 503, { status: "unhealthy", redis: "unreachable" }); }
      }
      return send(res, 200, { status: "ok" });
    }
    if (req.url === "/check") {
      if (req.method !== "POST") return send(res, 405, { error: "method not allowed" }, { Allow: "POST" });
      return await handleCheck(req, res);
    }
    return send(res, 404, { error: "not found" });
  } catch (err) {
    if (err.code === "STORE_UNAVAILABLE") {                        // fail-closed policy
      return send(res, 503, { error: "rate limiter unavailable" }, { "Retry-After": "1" });
    }
    console.error(err);
    send(res, 500, { error: "internal error" });
  }
});

server.listen(config.port, () => console.log(`listening on port ${config.port} (store: ${config.store}, failMode: ${config.failMode})`));

// Docker stops containers with SIGTERM; without this handler Node ignores it and Docker waits 10 s before killing.
function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
