
const { checkReqIsAllowed } =require( '../src/tokenBucket');
const test = require('node:test');
const assert = require('node:assert/strict');

test('bucket allows 5 requests, rejects the 6th, then refills', () => {
  // No previous state means this is the first request.
  let r = undefined;

  for (let i = 0; i < 5; i++) {
    //previous r take if not take undefined(initial position)
    r = checkReqIsAllowed(r ? r.state : undefined, 0, 5, 1);
    assert.strictEqual(r.allowed, true);
  }

  // The bucket is empty. No time has passed, so reject request 6.
  r = checkReqIsAllowed(r.state, 0, 5, 1);
  assert.strictEqual(r.allowed, false);
  assert.strictEqual(r.retryAfterSec, 1);

  // 2000 milliseconds = 2 seconds. Two tokens refill; one is spent.
  r = checkReqIsAllowed(r.state, 2000, 5, 1);
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.state.tokens, 1);
});

// Refill must never exceed the bucket's capacity.
test('bucket caps refilled tokens at capacity', () => {
  // Start empty, with the last update at time zero.
  const state = { tokens: 0, last: 0 };

  // 100000 ms = 100 seconds. The bucket can hold at most 5 tokens.
  const r = checkReqIsAllowed(state, 100000, 5, 1);

  // It fills to 5, then spends 1, leaving 4.
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.state.tokens, 4);
});
