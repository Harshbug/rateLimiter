#!/usr/bin/env bash
# Runs test cases TC1-TC9 (Table 5.1) against the running stack and prints PASS or FAIL for each.
# Usage: bash test/run-tests.sh | tee test-results.txt
# Needs: curl, node, and the stack running (docker compose up -d). Takes about 25 seconds.
BASE=${BASE_URL:-http://localhost:8080}
CAP=${CAPACITY:-100}            # must match the CAPACITY the service runs with
REFILL=${REFILL_PER_SEC:-10}
RUN=$(date +%s)                 # makes every key unique per run, so old buckets never interfere
H='Content-Type: application/json'
pass=0; fail=0

post()   { curl -s -i -X POST "$BASE/check" -H "$H" -d "$1" | tr -d '\r'; }   # full response: status line, headers, body
code()   { head -1 | awk '{print $2}'; }                                       # status code from a response
header() { grep -i "^$1:" | head -1 | sed 's/^[^:]*: *//'; }                  # value of one header
check()  {                                                                     # check <name> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "PASS  $1  (expected $2, got $3)"; pass=$((pass+1))
  else echo "FAIL  $1  (expected $2, got $3)"; fail=$((fail+1)); fi
}

echo "== Rate limiter tests against $BASE (capacity $CAP, refill $REFILL/s) =="

# TC1: a first request for a new key is allowed and leaves capacity minus cost tokens
r=$(post "{\"key\":\"tc1-$RUN\"}")
check "TC1 first request allowed"            200 "$(echo "$r" | code)"
check "TC1 remaining = capacity - 1"         $((CAP-1)) "$(echo "$r" | header x-ratelimit-remaining)"

# TC2: send more than the capacity at once; the excess is rejected with 429 and Retry-After
start=$(date +%s.%N)
out=$(seq 1 $((CAP+50)) | xargs -P $((CAP+50)) -I{} sh -c \
  "curl -s -i -X POST $BASE/check -H '$H' -d '{\"key\":\"tc2-$RUN\"}' | tr -d '\r' | awk 'NR==1{c=\$2} tolower(\$1)==\"retry-after:\"{r=\$2} END{print c, r}'")
end=$(date +%s.%N)
admitted=$(echo "$out" | awk '$1==200' | wc -l)
denied=$(echo "$out" | awk '$1==429' | wc -l)
bound=$(awk -v c=$CAP -v r=$REFILL -v s=$start -v e=$end 'BEGIN{printf "%d", c + r*(e-s) + 1}')   # C + r*T (+1 for rounding)
check "TC2 some requests rejected (429)"     yes "$([ "$denied" -ge 1 ] && echo yes || echo no)"
check "TC2 admitted at most C + r*T ($bound)" yes "$([ "$admitted" -le "$bound" ] && echo yes || echo no)"
echo "      (sent $((CAP+50)): admitted $admitted, denied $denied)"
retry=$(echo "$out" | awk '$1==429 && $2!=""{print $2; exit}')
check "TC2 429 carries Retry-After"          yes "$([ -n "$retry" ] && echo yes || echo no)"

# TC3: wait for the Retry-After time, then the same key is allowed again
sleep $(( ${retry:-1} + 1 ))
check "TC3 allowed after waiting Retry-After" 200 "$(post "{\"key\":\"tc2-$RUN\"}" | code)"

# TC4: after a long idle time the bucket is full but never above capacity
post "{\"key\":\"tc4-$RUN\"}" > /dev/null
sleep $(( CAP / REFILL + 2 ))
check "TC4 after idle, remaining still capacity - 1" $((CAP-1)) "$(post "{\"key\":\"tc4-$RUN\"}" | header x-ratelimit-remaining)"

# TC5: a different key is not affected by an exhausted one
r=$(post "{\"key\":\"tc5-$RUN\"}")
check "TC5 independent key allowed"          200 "$(echo "$r" | code)"
check "TC5 independent key has full bucket"  $((CAP-1)) "$(echo "$r" | header x-ratelimit-remaining)"

# TC6: missing or empty key
check "TC6 missing key -> 400"               400 "$(post '{}' | code)"
check "TC6 empty key -> 400"                 400 "$(post '{"key":""}' | code)"

# TC7: oversized key and invalid cost
long=$(head -c 65 /dev/zero | tr '\0' a)
check "TC7 65-character key -> 400"         400 "$(post "{\"key\":\"$long\"}" | code)"
check "TC7 cost 0 -> 400"                   400 "$(post '{"key":"x","cost":0}' | code)"
check "TC7 cost above capacity -> 400"      400 "$(post "{\"key\":\"x\",\"cost\":$((CAP+1))}" | code)"
check "TC7 cost not a number -> 400"        400 "$(post '{"key":"x","cost":"a"}' | code)"

# TC8: one key through nginx: remaining keeps falling no matter which replica answers
first=""; last=""; served=""
for i in 1 2 3 4 5 6; do
  r=$(post "{\"key\":\"tc8-$RUN\"}")
  [ -z "$first" ] && first=$(echo "$r" | header x-ratelimit-remaining)
  last=$(echo "$r" | header x-ratelimit-remaining)
  served="$served $(echo "$r" | header x-served-by)"
done
check "TC8 remaining decreases across requests" yes "$([ "$last" -lt "$first" ] && echo yes || echo no)"
check "TC8 several replicas answered"          yes "$([ "$(echo $served | tr ' ' '\n' | sort -u | wc -l)" -ge 2 ] && echo yes || echo no)"
echo "      (answered by:$served)"

# TC9: concurrent burst through nginx never exceeds C + r*T
res=$(BASE_URLS=$BASE CAPACITY=$CAP REFILL_PER_SEC=$REFILL node "$(dirname "$0")/race-http.js")
over=$(echo "$res" | grep overAdmission | grep -o '[0-9]*')
echo "$res" | tr -d '\n' | tr -s ' '; echo
check "TC9 over-admission is zero"           0 "$over"

echo "== $pass passed, $fail failed =="
[ "$fail" -eq 0 ]
