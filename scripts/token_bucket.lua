-- Atomic token bucket: refill, decide, save. Redis runs this whole script as one indivisible step.
-- KEYS[1] = bucket key
-- ARGV[1] = capacity, ARGV[2] = refill rate (tokens per second)
-- ARGV[3] = cost,     ARGV[4] = expiry in seconds
local t = redis.call("TIME")                                -- Redis own clock: {seconds, microseconds}
local now = t[1] * 1000 + math.floor(t[2] / 1000)             -- milliseconds

local capacity = tonumber(ARGV[1])
local rate     = tonumber(ARGV[2])
local cost     = tonumber(ARGV[3])
local ttl      = tonumber(ARGV[4])

local data   = redis.call("HMGET", KEYS[1], "tokens", "ts")   -- read both fields of the hash
local tokens = tonumber(data[1])
local last   = tonumber(data[2])

if tokens == nil then                                         -- first-time caller: full bucket
  tokens = capacity
  last = now
end

local elapsed = math.max(0, now - last)                       -- never negative
tokens = math.min(capacity, tokens + (elapsed / 1000) * rate) -- lazy refill, capped at capacity

local allowed = 0
local retry_ms = 0
if tokens >= cost then
  allowed = 1
  tokens = tokens - cost
else
  retry_ms = math.ceil(((cost - tokens) / rate) * 1000)
end

redis.call("HSET", KEYS[1], "tokens", tokens, "ts", now)      -- write back in the same uninterrupted step
redis.call("EXPIRE", KEYS[1], ttl)

return { allowed, tostring(tokens), retry_ms }                -- tokens as text: Lua floats would be truncated
