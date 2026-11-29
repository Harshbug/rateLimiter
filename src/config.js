function num(name, fallback) {
  const raw = process.env[name];                 // read the setting; undefined if nobody set it
  if (raw === undefined) return fallback;        // not set: use the default
  const n = Number(raw);                         // env values are always text, so convert to a number
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  return n;
}

module.exports = {
  port: num('PORT', 3000),
  capacity: num('CAPACITY', 10),
  refillPerSec: num('REFILL_PER_SEC', 5),
  ttlSec: num('TTL_SEC', 60),
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
};