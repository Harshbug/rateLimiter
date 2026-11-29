// k6 load test for the scenarios of Table 5.2.
// Run one scenario at a time:  k6 run -e SCENARIO=s1 k6/load-test.js     (s1, s2, s3 or s4)
// S5 (scaling) is S4 repeated with 1, 2 and 3 replicas.
import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const SCENARIO = (__ENV.SCENARIO || 's4').toLowerCase();
const KEYS = Number(__ENV.KEYS || 1000);

// A 429 is a correct answer from a rate limiter, not a failure, so only other statuses count as errors.
http.setResponseCallback(http.expectedStatuses(200, 429));

const allowed = new Counter('decisions_allowed');     // 200
const denied = new Counter('decisions_denied');       // 429
const degraded = new Counter('decisions_degraded');   // allowed only because Redis was unreachable (should be 0)

const scenarios = {
  // S1: 300 simultaneous requests for one key (300 virtual users, one request each)
  s1: { executor: 'shared-iterations', vus: 300, iterations: 300, maxDuration: '30s' },
  // S2: steady 5 requests/second for one key for 30 s (below the limit of 10/s)
  s2: { executor: 'constant-arrival-rate', rate: 5, timeUnit: '1s', duration: '30s', preAllocatedVUs: 10, maxVUs: 50 },
  // S3: steady 20 requests/second for one key for 30 s (above the limit)
  s3: { executor: 'constant-arrival-rate', rate: 20, timeUnit: '1s', duration: '30s', preAllocatedVUs: 20, maxVUs: 100 },
  // S4: 50 virtual users spreading traffic over 1,000 keys for 60 s
  s4: { executor: 'constant-vus', vus: 50, duration: '60s' },
};
if (!scenarios[SCENARIO]) throw new Error('SCENARIO must be one of: s1, s2, s3, s4');

export const options = {
  scenarios: { [SCENARIO]: scenarios[SCENARIO] },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  thresholds: { http_req_failed: ['rate<0.01'], checks: ['rate>0.99'] },
};

// setup() runs once: a fresh run id gives single-key scenarios a brand-new bucket every time.
export function setup() {
  return { runId: Date.now() };
}

export default function (data) {
  const key = SCENARIO === 's4'
    ? 'user-' + ((__VU * 7919 + __ITER) % KEYS)        // spread over KEYS different clients
    : SCENARIO + '-' + data.runId;                     // one shared client for s1, s2, s3

  const res = http.post(`${BASE}/check`, JSON.stringify({ key }), {
    headers: { 'Content-Type': 'application/json' },
  });

  check(res, { 'status is 200 or 429': (r) => r.status === 200 || r.status === 429 });
  if (res.status === 200) allowed.add(1);
  else if (res.status === 429) denied.add(1);
  if (res.headers['X-Ratelimit-Degraded'] !== undefined) degraded.add(1);
}
