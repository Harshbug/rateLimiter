// All tunable values come from environment variables, with the defaults used in the report (Table 4.3).
function num(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);   // fail fast on bad config
  return n;
}

function str(name, fallback) {
  const raw = process.env[name];
  return raw === undefined || raw === "" ? fallback : raw;
}

const failMode = str("FAIL_MODE", "open");
if (failMode !== "open" && failMode !== "closed") throw new Error("FAIL_MODE must be open or closed");

// somewhere here we are giving away naive and redis logic
const store = str("STORE", "memory");
if (!["memory", "naive", "redis"].includes(store)) throw new Error("STORE must be memory, naive or redis");

module.exports = {
  port: num("PORT", 3000),
  capacity: num("CAPACITY", 100),              // C: maximum burst
  refillPerSec: num("REFILL_PER_SEC", 10),     // r: tokens added per second
  ttlSec: num("TTL_SEC", 120),                 // idle expiry; must exceed C / r (= 10 s)
  store,                                       // memory | naive (race demo only) | redis
  redisUrl: str("REDIS_URL", "redis://localhost:6379"),
  failMode,                                    // open | closed
  redisTimeoutMs: num("REDIS_TIMEOUT_MS", 100),
  logRequests: str("LOG_REQUESTS", "true") !== "false",
};
