const config = require('../config');
const { checkReqIsAllowed } = require('../tokenBucket')

//stores user bucket state in store
const store = new Map();

async function consume(key) {
    //Get the existing state for this key
    //pulling the previous state if exist that what make this logic works wrna everytime it will start fresh
    const state = store.get(key);

    // run the token bucket algorithm
    const result = checkReqIsAllowed(
        state,
        Date.now(),
        config.capacity,
        config.refillPerSec
    );

    // 3. Save the updated state
    store.set(key, result.state);

    // 4. Return the response in the agreed format
    return {
        allowed: result.allowed,
        remaining: Math.floor(result.state.tokens),
        retryAfterSec: result.retryAfterSec
    };
}

module.exports={ consume }