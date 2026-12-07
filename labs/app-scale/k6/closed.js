// 닫힌 부하: VU 수만큼 요청을 계속 보낸다. 처리량 상한과 그때의 지연을 본다.
// 환경 변수: PATH_Q(예: /cpu?n=6000), VUS, DURATION
// gracefulStop 0s: 측정 시간이 끝나면 진행 중인 요청을 기다리지 않는다. 기다리면 그 시간이 분모에 들어가
// 초당 처리가 낮게 계산된다(2026-12-07 E3 첫 시도에서 1,040건이 417건으로 보였다)
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    closed: {
      executor: 'constant-vus',
      vus: Number(__ENV.VUS || 16),
      duration: __ENV.DURATION || '30s',
      gracefulStop: '0s',
    },
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: true,
};

const url = `http://lb${__ENV.PATH_Q}`;

export default function () {
  const r = http.get(url, { timeout: '60s' });
  check(r, { '200': (x) => x.status === 200 });
}
