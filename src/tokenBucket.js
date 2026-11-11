// this function will check if the request is allowed 
//there should be how many times already req made token owned
//total capacity

export function checkReqIsAllowed(state,now,capacity,refillRate){
    const current=state || { tokens: capacity, last: now };
    //how many times passed 
    const elapsedSec = (now - current.last) / 1000;
    //how much refilled from the last time
    const refilled = Math.min(capacity, current.tokens + elapsedSec * refillRate);

      if (refilled >= 1) {
    return { allowed: true, state: { tokens: refilled - 1, last: now }, retryAfterSec: 0 };
  }
  const retryAfterSec = Math.ceil((1 - refilled) / refillRate);
  return { allowed: false, state: { tokens: refilled, last: now }, retryAfterSec };
}

// module.exports = { checkReqIsAllowed };