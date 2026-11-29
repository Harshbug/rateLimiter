// one function that takes the parsed body and returns either an error message or nothingone function that takes the parsed body and returns either an error message or nothing

const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,64}$/;      // 1 to 64 characters from a safe set

function validateKey(key) {
  if (typeof key !== "string") return "key must be a string";
  if (!KEY_PATTERN.test(key)) return "key must be 1-64 characters: letters, digits, - _ . :";
  return null;                                       // null means no problem found
}

// cost is optional (default 1). It must be a whole number from 1 up to maxCost.
// maxCost is the bucket capacity: a request costing more than the capacity could never succeed.
function validateCost(cost, maxCost) {
  if (cost === undefined) return null;
  if (!Number.isInteger(cost) || cost < 1 || cost > maxCost) {
    return `cost must be a whole number from 1 to ${maxCost}`;
  }
  return null;
}

module.exports = { validateKey, validateCost };