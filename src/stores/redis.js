// Production store: one Lua script call per decision. Applies the failure policy when Redis is unreachable.
const fs = require("node:fs");
const path = require("node:path");
const Redis = require("ioredis");
const config = require("../config");

const script = fs.readFileSync(path.join(__dirname, "../../scripts/token_bucket.lua"), "utf8");

const client = new Redis(config.redisUrl, {
  enableOfflineQueue: false,                                       // when Redis is down, fail at once instead of queueing
  maxRetriesPerRequest: 1,
  retryStrategy: (times) => Math.min(times * 100, 2000),           // keep reconnecting, slowly
});
client.on("error", (err) => console.error("redis error:", err.message));   // an unhandled error event would crash Node

let sha = null;                                                    // fingerprint of the script inside Redis
async function loadScript() { sha = await client.script("LOAD", script); }

function withTimeout(promise, ms) {                                // race the call against a timer
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("REDIS_TIMEOUT")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runScript(redisKey, cost) {
  if (!sha) await loadScript();
  const args = [1, redisKey, config.capacity, config.refillPerSec, cost, config.ttlSec];
  try {
    return await client.evalsha(sha, ...args);                     // call by fingerprint, script text is not resent
  } catch (err) {
    if (String(err.message).includes("NOSCRIPT")) {                // Redis restarted and forgot the script
      await loadScript();
      return await client.evalsha(sha, ...args);                   // retry once
    }
    throw err;
  }
}

async function consume(key, cost = 1) {
  try {
    const reply = await withTimeout(runScript("rl:" + key, cost), config.redisTimeoutMs);
    return {
      allowed: reply[0] === 1,
      remaining: Math.floor(Number(reply[1])),
      retryAfterSec: Math.ceil(Number(reply[2]) / 1000),
    };
  } catch (err) {
    console.error("store failure:", err.message);
    if (config.failMode === "open") {
      return { allowed: true, remaining: config.capacity, retryAfterSec: 0, degraded: true };   // allow, and mark it
    }
    const e = new Error("STORE_UNAVAILABLE");
    e.code = "STORE_UNAVAILABLE";
    throw e;// server turns this into a 503
  }
}

async function ping() { await withTimeout(client.ping(), config.redisTimeoutMs); }

module.exports = { consume, ping };
