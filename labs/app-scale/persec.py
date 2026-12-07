"""k6 CSV 출력을 초 단위로 묶는다: 초, 보낸 요청, 200 응답, 실패, p95(ms)."""
import csv
import sys
from collections import defaultdict

rows = defaultdict(list)
status = defaultdict(lambda: [0, 0])
t0 = None
with open(sys.argv[1]) as fh:
    for r in csv.DictReader(fh):
        if r["metric_name"] != "http_req_duration":
            continue
        t = int(r["timestamp"])
        t0 = t if t0 is None else min(t0, t)
        rows[t].append(float(r["metric_value"]))
        status[t][0 if r.get("status") == "200" else 1] += 1

print("sec\tsent\tok\tfail\tp95_ms")
for t in sorted(rows):
    v = sorted(rows[t])
    p95 = v[min(len(v) - 1, int(len(v) * 0.95))]
    ok, fail = status[t]
    print(f"{t - t0}\t{len(v)}\t{ok}\t{fail}\t{p95:.1f}")
