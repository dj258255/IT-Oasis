"""k6 --summary-export JSON 한 개를 한 줄로 줄인다: 이름, 초당 처리, p50, p95, p99, 실패율, 요청 수."""
import json
import sys

path, name = sys.argv[1], sys.argv[2]
try:
    m = json.load(open(path))["metrics"]
except Exception as e:  # 파일이 없으면 0 으로 뭉개지 말고 실패를 드러낸다
    print(f"{name}\tERROR\t{e}")
    sys.exit(0)
d = m["http_req_duration"]
f = m.get("http_req_failed", {})
fail = f.get("value", f.get("rate", "?"))
print(
    f"{name}\t{m['http_reqs']['rate']:.1f}\t{d['p(50)']:.1f}\t{d['p(95)']:.1f}\t{d['p(99)']:.1f}"
    f"\t{fail}\t{m['http_reqs']['count']}"
)
