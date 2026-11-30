#!/usr/bin/env bash
# Failure tests TC10, TC11, TC12 (and TC13 with FULL=1) from Table 5.1, run against the Docker Compose stack.
# Usage:  bash test/failure-tests.sh | tee failure-results.txt          (about 1 minute)
#         FULL=1 bash test/failure-tests.sh | tee failure-results.txt   (adds TC13 expiry and the unhealthy check, about 3 minutes)
# Needs the stack running on the Lua store: docker compose up -d   (it stops replicas and Redis, then restores them)
BASE=${BASE_URL:-http://localhost:8080}
CAP=${CAPACITY:-100}
TTL=${TTL_SEC:-120}
RUN=$(date +%s)                      # unique keys per run
H='Content-Type: application/json'
pass=0; fail=0; stopped_app=""

post()   { curl -s -m 5 -i -X POST "$BASE/check" -H "$H" -d "$1" | tr -d '\r'; }   # full response, gives up after 5 s
code()   { head -1 | awk '{print $2}'; }                                            # status code of a response
header() { grep -i "^$1:" | head -1 | sed 's/^[^:]*: *//'; }                        # value of one header
health() { curl -s -m 5 -o /dev/null -w "%{http_code}" "$BASE/health"; }            # status code of /health
rcli()   { docker compose exec -T redis redis-cli "$@" | tr -d '\r'; }              # run a Redis command inside the container
wait_for() { local n=$1; shift; local i=0; while [ $i -lt $n ]; do "$@" >/dev/null 2>&1 && return 0; sleep 1; i=$((i+1)); done; return 1; }
health_ok() { [ "$(health)" = "200" ]; }
unhealthy() { for id in $(docker compose ps -q app); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$id")" = unhealthy ] && return 0; done; return 1; }
check()  {                                                                           # check <name> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "PASS  $1  (expected $2, got $3)"; pass=$((pass+1))
  else echo "FAIL  $1  (expected $2, got $3)"; fail=$((fail+1)); fi
}

# Whatever happens, leave the stack running again at the end.
cleanup() {
  docker compose start redis >/dev/null 2>&1
  [ -n "$stopped_app" ] && docker start "$stopped_app" >/dev/null 2>&1
}
trap cleanup EXIT

echo "== Failure tests against $BASE =="

# Pre-flight: the replicas must run the real (Lua) store, and the stack must be healthy.
store=$(docker compose exec -T app printenv STORE 2>/dev/null | tr -d '\r')
if [ "$store" != "redis" ]; then
  echo "STOP: the replicas run STORE='$store', not 'redis'. Fix: docker compose up -d --force-recreate app nginx"; exit 2
fi
health_ok || { echo "STOP: $BASE/health is not 200. Wait until docker compose ps shows everything healthy."; exit 2; }

# TC13 setup (FULL only): create a key now; its expiry is checked later, before Redis is stopped
if [ -n "$FULL" ]; then
  post "{\"key\":\"tc13-$RUN\"}" > /dev/null; t13=$(date +%s)
  ttl=$(rcli ttl "rl:tc13-$RUN")
  check "TC13 new key has an expiry of about $TTL s" yes "$([ "${ttl:-0}" -ge $((TTL-10)) ] && [ "${ttl:-0}" -le "$TTL" ] && echo yes || echo no)"
fi

# ---------------- TC10: stop one replica during traffic ----------------
echo "-- TC10: stop one replica while requests are flowing"
tmp=$(mktemp)
( for i in $(seq 1 80); do
    curl -s -m 10 -o /dev/null -w "%{http_code} %{time_total}\n" -X POST "$BASE/check" -H "$H" -d "{\"key\":\"tc10-$RUN\"}"
    sleep 0.1
  done > "$tmp" ) &
loop=$!
sleep 2
stopped_app=$(docker compose ps -q app | sed -n 2p)       # the second replica
docker stop "$stopped_app" > /dev/null
wait $loop
total=$(wc -l < "$tmp"); ok=$(awk '$1==200' "$tmp" | wc -l)
slowest=$(awk '{if ($2>m) m=$2} END{print m+0}' "$tmp")
check "TC10 every request answered 200 while a replica was down ($total sent)" "$total" "$ok"
check "TC10 slowest request under 3 s (it was $slowest s)" yes "$(awk -v s="$slowest" 'BEGIN{print (s<3) ? "yes" : "no"}')"
check "TC10 bucket state still in Redis" 1 "$(rcli hexists "rl:tc10-$RUN" tokens)"
echo "   restoring the stopped replica..."
docker start "$stopped_app" > /dev/null
wait_for 40 sh -c "[ \"\$(docker inspect -f '{{.State.Health.Status}}' $stopped_app)\" = healthy ]"
docker compose restart nginx > /dev/null 2>&1                # nginx looks up the replica addresses again
stopped_app=""
wait_for 30 health_ok

# ---------------- TC13 (FULL only): idle key expires ----------------
if [ -n "$FULL" ]; then
  left=$(( TTL + 5 - ($(date +%s) - t13) ))
  if [ "$left" -gt 0 ]; then echo "-- TC13: waiting $left s for the idle key to expire..."; sleep "$left"; fi
  check "TC13 idle key removed after $TTL s" 0 "$(rcli exists "rl:tc13-$RUN")"
fi

# ---------------- TC11: stop Redis ----------------
echo "-- TC11: stop Redis"
post "{\"key\":\"pre-$RUN\"}" > /dev/null
check "   (setup) a bucket exists before the outage" 1 "$(rcli exists "rl:pre-$RUN")"
docker compose stop redis > /dev/null 2>&1
r=$(post "{\"key\":\"tc11-$RUN\"}")
check "TC11 request still answered 200 (fail-open)" 200 "$(echo "$r" | code)"
check "TC11 response marked X-RateLimit-Degraded" true "$(echo "$r" | header x-ratelimit-degraded)"
check "TC11 /health reports 503" 503 "$(health)"
if [ -n "$FULL" ]; then
  echo "   waiting up to 60 s for Docker to mark the replicas unhealthy..."
  if wait_for 60 unhealthy; then u=yes; else u=no; fi
  check "TC11 replicas marked unhealthy but still running" yes "$u"
fi

# ---------------- TC12: restart Redis ----------------
echo "-- TC12: restart Redis"
docker compose start redis > /dev/null 2>&1
start=$(date +%s); recovered=no; r=""
for i in $(seq 1 30); do
  r=$(post "{\"key\":\"tc12-$RUN\"}")
  if [ "$(echo "$r" | code)" = 200 ] && [ -z "$(echo "$r" | header x-ratelimit-degraded)" ]; then recovered=yes; break; fi
  sleep 1
done
check "TC12 service recovered without a restart (200, not degraded)" yes "$recovered"
echo "      (recovered after about $(( $(date +%s) - start )) s)"
check "TC12 new client got a fresh bucket" $((CAP-1)) "$(echo "$r" | header x-ratelimit-remaining)"
wait_for 20 rcli ping
check "TC12 old bucket gone (Redis keeps no data across a restart)" 0 "$(rcli exists "rl:pre-$RUN")"
wait_for 40 health_ok
check "TC12 /health back to 200" 200 "$(health)"

echo "== $pass passed, $fail failed =="
[ "$fail" -eq 0 ]
