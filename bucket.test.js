import { checkReqIsAllowed } from './bucket.js';
import test from 'node:test';
import assert from 'node:assert/strict';    

test('first request on a full bucket is allowed', () => {   
  // (state,now,capacity,refillRate)
  // const result = checkReqIsAllowed(0,0,5,1
    
  let r = checkReqIsAllowed(undefined, 0, 5, 1);   // first call: no stored state yet
  r = checkReqIsAllowed(r.state, 0, 5, 1);          // second call: feed in the state the last call returned
  assert.strictEqual(r.allowed, true);   
});