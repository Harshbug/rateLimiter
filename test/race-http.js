// Concurrency test (scenario S1): fire N simultaneous requests for ONE key and count how many are admitted.
// Usage: BASE_URLS=http://localhost:8080 node test/race-http.js
// Several comma-separated URLs are used round-robin (handy for testing without nginx).
const URLS = (process.env.BASE_URLS || 'http://localhost:8080').split(',');
const N = Number(process.env.N || 300);
const CAPACITY = Number(process.env.CAPACITY || 100);
const REFILL = Number(process.env.REFILL_PER_SEC || 10);

(async () => {
  const key = 'race-' + Date.now();                       // fresh key, so the bucket starts full
  const started = Date.now();

  const results = await Promise.all(Array.from({ length: N }, (_, i) =>
    fetch(URLS[i % URLS.length] + '/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    }).then((r) => r.status).catch(() => 0)
  ));

  const seconds = (Date.now() - started) / 1000;
  const count = (code) => results.filter((s) => s === code).length;
  const admitted = count(200);
  const bound = Math.floor(CAPACITY + REFILL * seconds);   // C + r*T
  console.log({
    sent: N, admitted, denied: count(429), other: N - admitted - count(429),
    elapsedSec: Number(seconds.toFixed(2)), bound,
    overAdmission: Math.max(0, admitted - bound),
  });
})();
