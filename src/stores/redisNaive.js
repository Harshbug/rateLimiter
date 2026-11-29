// DEMONSTRATION ONLY: the unsafe version. It reads, decides and writes as three separate steps,
// so concurrent requests can both read the same token count. used to show the race condition 
const Redis = require("ioredis");
const config = require("../config");
const { checkReqIsAllowed } = require("../tokenBucket");

const client = new Redis(config.redisUrl);
client.on("error", (err) => console.error("redis error:", err.message));

async function consume(key, cost = 1) {
  const k = "rl:" + key;

  const data = await client.hgetall(k);                            // STEP 1: READ  ({} if the key does not exist)
  const state = data.tokens === undefined
    ? undefined
    : { tokens: Number(data.tokens), last: Number(data.ts) };      // Redis stores text, convert back to numbers

  const result = checkReqIsAllowed(state, Date.now(), config.capacity, config.refillPerSec, cost);   // STEP 2: DECIDE

  await client.hset(k, "tokens", String(result.state.tokens), "ts", String(result.state.last));       // STEP 3: WRITE
  await client.expire(k, config.ttlSec);                           // another request can run between steps 1 and 3

  return {
    allowed: result.allowed,
    remaining: Math.floor(result.state.tokens),
    retryAfterSec: result.retryAfterSec,
  };
}

module.exports = { consume };





















