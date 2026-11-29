// this function will check if the request is allowed 
//there should be how many times already req made token owned
//total capacity

// Pure token bucket logic: no HTTP, no Redis, no clock. Time is passed in.
// state = { tokens, last } or undefined for a first-time caller. last is in milliseconds.
function checkReqIsAllowed(state, now, capacity, refillPerSec, cost = 1) {
  const current = state || { tokens: capacity, last: now };          // new caller starts with a full bucket

  const elapsedSec = Math.max(0, now - current.last) / 1000;         // never negative, even if the clock steps back
  const refilled = Math.min(capacity, current.tokens + elapsedSec * refillPerSec);   // lazy refill, capped

  if (refilled >= cost) {
    return { allowed: true, state: { tokens: refilled - cost, last: now }, retryAfterSec: 0 };
  }
  const retryAfterSec = Math.ceil((cost - refilled) / refillPerSec); // round up so the client never returns too early
  return { allowed: false, state: { tokens: refilled, last: now }, retryAfterSec };
}

module.exports = { checkReqIsAllowed };
