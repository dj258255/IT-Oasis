// 열린 부하: 초당 RATE 건을 고정해 보낸다. 장애 · 재시작 실험에서 초마다 실패와 지연을 본다.
// 환경 변수: PATH_Q, RATE, DURATION
import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    steady: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 100),
      timeUnit: '1s',
      duration: __ENV.DURATION || '90s',
      preAllocatedVUs: 400,
      maxVUs: 2000,
    },
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
  discardResponseBodies: true,
};

const url = `http://lb${__ENV.PATH_Q}`;

export default function () {
  const r = http.get(url, { timeout: '10s' });
  check(r, { '200': (x) => x.status === 200 });
}
