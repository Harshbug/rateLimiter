// one function that takes the parsed body and returns either an error message or nothingone function that takes the parsed body and returns either an error message or nothing

const { promiseHooks } = require("node:v8");
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;

function validateKey(key) {
  if (typeof key !== 'string') return 'key must be a string';          // catches missing key, numbers, objects
  if (!KEY_PATTERN.test(key)) return 'key must be 1-64 characters: letters, digits, - _ . :';
  return null;                                                         // null means "no problem found"
}

module.exports = { validateKey };