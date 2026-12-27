---
title: '앱 서버 스케일 아웃의 이득과 비용'
slug: theory/app-server-scale-out
description: '같은 코어 4개를 Spring Boot 1대 × 4코어와 4대 × 1코어로 나눠 쟀습니다. CPU만 쓰는 요청은 처리량이 같았습니다. 4대가 4배 빨랐던 두 실험에서는 DB 커넥션과 요청 스레드도 4배로 늘어 있었고 1대에서 그 값만 맞추자 차이가 사라졌습니다. 대수가 사 주는 것은 한 대가 죽을 때의 여유입니다. 앱 하나가 15초 동안 죽었을 때 1대 구성은 요청 9천여 건을 잃었고 4대 구성은 그동안 실패가 없었습니다. 그 여유의 값으로 JVM 메모리 2.6배와 DB 연결 4배를 냅니다.'
date: 2026-12-07
category: theory/Performance
topics:
  - performance
tags:
  - 스케일 아웃
  - Spring Boot
  - Tomcat
  - HikariCP
  - 가상 스레드
  - 용량 계획
draft: false
---

DB는 먼저 한 대를 키우고 앱 서버는 대수를 늘린다는 말을 자주 듣습니다. DB 쪽 이유는 분명합니다. 데이터가 한 곳에 있어야 트랜잭션과 정합성이 쉬워지고 나누는 순간 샤딩과 분산 트랜잭션이라는 큰 비용이 생깁니다. 앱 서버는 왜 반대 방향일까요? 앱 서버도 결국 CPU를 쓰는 프로세스이고 코어가 많은 기계 한 대를 쓰는 편이 더 단순해 보입니다.

그래서 같은 코어 4개를 두 가지로 나눠 쟀습니다. Spring Boot 앱 1대에 4코어를 주는 구성(A)과 1코어짜리 앱 4대를 nginx 뒤에 두는 구성(B)입니다. CPU만 쓰는 요청에서는 처리량이 1% 안쪽으로 같았습니다. B가 A보다 4배 빨랐던 실험이 둘 있었는데 그때 B에서는 DB 커넥션과 요청 스레드도 각각 4배로 늘어 있었습니다. A에서 그 값만 맞추자 차이가 사라졌습니다. 대수가 사 주는 것은 한 대가 죽을 때의 여유입니다. 앱 하나를 15초 동안 죽이자 1대 구성은 그동안 들어온 요청을 모두 잃었고 4대 구성은 남은 3대가 받아 그동안 실패가 없었습니다. 그 여유의 값으로 JVM 메모리 2.6배와 DB 연결 4배를 냅니다.

## 1. 앱 서버와 DB는 왜 늘리는 방향이 다를까?

상태를 어디에 두느냐가 갈립니다. 12-Factor App은 앱 프로세스가 상태를 갖지 않아야 한다고 적고 같은 사용자의 요청을 같은 프로세스로 보내는 방식까지 금지합니다.

> "Sticky sessions are a violation of twelve-factor and should never be used or relied upon." ([12-Factor, Processes](https://12factor.net/processes))

상태가 없으면 어느 프로세스가 요청을 받아도 결과가 같으니 프로세스를 하나 더 띄우는 것만으로 늘릴 수 있습니다. 같은 문서는 이렇게 늘려야 하는 이유로 기계 한 대의 크기 상한을 듭니다.

> "But an individual VM can only grow so large (vertical scale), so the application must also be able to span multiple processes running on multiple physical machines." ([12-Factor, Concurrency](https://12factor.net/concurrency))

메이투안이 2017년 컨테이너 플랫폼 도입 글에 남긴 사례가 이 비대칭을 그대로 보여 줍니다. 무상태 업무는 트래픽 출렁임에 대비해 늘 켜 두던 8코어 8GB 가상머신 32대를 컨테이너 3대와 탄력 확장으로 바꿨고 평균 단일 QPS가 85% 올랐습니다. 바로 다음 문단은 상태를 가진 쪽 이야기입니다.

> "一些有状态的业务，例如数据库和缓存，运行时调整CPU、内存和磁盘是常见的需求。" ([美团点评容器平台, 2017](https://tech.meituan.com/2017/01/23/mt-docker-practice.html))

상태가 없는 쪽은 대수로, 상태를 가진 쪽은 한 대의 자원으로 조정한다는 뜻입니다. 다만 이 비대칭은 앱을 늘리기 쉬운 이유를 말할 뿐이고 늘리면 얼마나 빨라지는지는 말해 주지 않습니다. 같은 자원에서 두 방식을 직접 비교한 1차 자료는 해외와 중국 기술 블로그에서 찾지 못했습니다. 그래서 직접 쟀습니다.

## 2. 같은 코어 4개를 어떻게 나눠 쟀을까?

| | A: 1대 × 4코어 | B: 4대 × 1코어 |
|---|---|---|
| 앱 컨테이너 | 1개, 코어 4개 고정, 메모리 2GB | 4개, 각각 코어 1개 고정, 메모리 512MB |
| JVM이 고른 GC · 힙 | G1, 1GB | Serial, 247MB씩 |
| 앞단 · DB · 부하 | nginx 1개, MySQL 8.4 1개, k6 (양쪽 같음) | 같음 |

앱은 Spring Boot 3.4와 Java 21이고 Tomcat 요청 스레드(기본 200개)와 Hikari 커넥션 풀(기본 10개)은 기본값 그대로 두었습니다. 요청은 병목이 하나씩만 있도록 세 가지를 만들었습니다. CPU만 쓰는 요청(약 3ms), DB 커넥션을 20ms 붙잡는 요청(`SELECT SLEEP`이라 MySQL CPU는 거의 쓰지 않음), 느린 바깥 API를 흉내 내 스레드를 200ms 붙잡는 요청입니다.

환경은 Apple M2 Pro 한 대 위의 실험 전용 리눅스 VM(10 vCPU)입니다. 앱 · nginx · MySQL · k6가 겹치지 않게 코어를 나눠 고정했습니다. 조건마다 워밍업 뒤 20초씩 세 번 쟀고 표에는 중앙값을 적었습니다. 측정 전 예측과 원자료는 [실험 저장소](https://github.com/dj258255/IT-Oasis/tree/main/labs/app-scale)에 있습니다.

## 3. CPU만 쓰는 요청은 어느 쪽이 빠를까?

같습니다. 포화된 뒤의 처리량은 1% 안쪽으로 차이가 없었습니다.

| 동시 요청(VU) | A 처리량(건/초) | B 처리량(건/초) | A p99 | B p99 |
|---:|---:|---:|---:|---:|
| 4 | 1,019 | 1,076 | 7.5ms | 8.0ms |
| 16 | 1,213 | 1,222 | 28.5ms | 39.6ms |
| 64 | 1,207 | 1,204 | 217.4ms | 205.5ms |

CPU 일의 총량은 코어 수가 정합니다. 코어 4개를 한 프로세스에 주든 네 프로세스에 나눠 주든 초당 할 수 있는 일은 같습니다. 동시 요청을 16에서 64로 늘려도 처리량은 그대로였고 p99만 5~7배 늘었습니다. 포화된 뒤 더 들어온 요청은 일을 늘리지 못하고 줄에서 기다리는 시간만 늘립니다.

차이는 메모리에서 났습니다. 부하를 준 뒤 A는 436MB, B는 4대 합계 1,157MB였습니다. 같은 일을 하는데 2.6배를 쓴 셈입니다. JVM은 프로세스마다 클래스 메타데이터, JIT 코드 캐시, 스레드 스택, 힙 여유분을 따로 갖기 때문입니다. 동시 요청 16에서 B의 p99가 1.4배 긴 것은 대기열이 넷으로 나뉜 영향으로 보입니다. A는 코어 4개가 줄 하나를 함께 처리하지만 B는 한 대 앞에 요청이 몰려도 옆 대가 대신 받지 못합니다. 다만 동시 요청 64에서는 이 차이가 보이지 않았고 이 부분은 실측 근거가 약합니다.

## 4. 4대가 4배 빨랐던 이유는 무엇일까?

DB를 기다리는 요청과 바깥 호출을 기다리는 요청에서는 B가 4배 빨랐습니다. 이때 B에서는 코어 말고도 함께 4배가 된 값이 있었습니다.

| 실험 | 조건 | 처리량(건/초) | p50 | 늘어난 것 |
|---|---|---:|---:|---|
| DB 20ms | A, 풀 10 | 464 | 430ms | |
| | B, 풀 10 × 4대 | 1,877 | 106ms | MySQL 연결 11 → 41 |
| | A, 풀 40 | 1,873 | 106ms | MySQL 연결 11 → 41 |
| 바깥 호출 200ms | A, 스레드 200 | 979 | 1,211ms | |
| | B, 스레드 200 × 4대 | 3,917 | 280ms | 요청 스레드 200 → 800 |
| | A, 가상 스레드 | 5,679 | 202ms | 스레드 상한 없음 |

![같은 코어 4개를 4대로 나눴을 때 요청 종류별로 빨라진 배수와 그 이유](/uploads/theory/app-server-scale-out/what-four-instances-bought.svg)

DB를 기다리는 요청의 상한은 커넥션 수를 쿼리 시간으로 나눈 값입니다. 풀 10개에 20ms면 초당 500건 남짓이고 A는 464건에서 멈췄습니다. B는 앱마다 풀을 10개씩 열어 MySQL이 받는 연결이 41개로 늘었고 그래서 4배가 나왔습니다. A의 풀만 40으로 올리자 1대로도 같은 1,873건이 나왔습니다.

이 실험은 앱 서버를 늘릴 때 DB 쪽에 어떤 일이 생기는지도 보여 줍니다. CPU만 쓰는 요청을 잴 때도 B에서는 MySQL 연결이 41개였습니다. 풀은 요청이 DB를 쓰든 말든 미리 열어 두기 때문입니다. 앱 대수 × 풀 크기가 그대로 DB의 연결 수가 됩니다. 알리바바가 2017년 다중 거점 구조로 간 이유를 적은 글에도 이 문제가 나옵니다.

> "随着业务发展，机器数目的增加，机房应用层水平伸缩瓶颈、数据库链接等都成了挑战" ([阿里巴巴异地多活, 2017](https://developer.aliyun.com/article/159566))

HikariCP 문서는 반대로 풀을 작게 두라고 권합니다. 출발점으로 `connections = ((core_count * 2) + effective_spindle_count)`를 제시하고 프런트엔드 사용자가 1만 명이라고 커넥션도 1만 개를 두는 것은 "shear insanity"라고 적습니다([About Pool Sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing)). 앱을 늘리면 풀 하나하나는 작아도 DB가 받는 합은 커집니다. 앱 대수를 정할 때 DB의 `max_connections`와 커넥션당 메모리를 같이 계산해야 하는 이유입니다.

바깥 호출을 기다리는 요청도 구조가 같습니다. Tomcat의 요청 스레드는 기본 200개입니다.

> "maxThreads The maximum number of request processing threads to be created by this Connector, which therefore determines the maximum number of simultaneous requests that can be handled. If not specified, this attribute is set to 200." ([Tomcat 10.1 HTTP Connector](https://tomcat.apache.org/tomcat-10.1-doc/config/http.html))

스레드 200개가 200ms씩 기다리면 상한은 초당 1,000건이고 A는 979건에서 멈췄습니다. CPU는 거의 놀고 있었습니다. B는 스레드가 800개라 4배가 나왔습니다. A에 `spring.threads.virtual.enabled=true`로 가상 스레드를 켜자 대수를 늘린 B보다 1.45배 많은 5,679건이 나왔습니다. 부하 도구가 보낼 수 있는 최대치(동시 1,200 ÷ 0.2초 = 초당 6,000건)의 95%입니다. p50도 202ms로, 기다리는 200ms 말고는 줄 서는 시간이 사라졌습니다. JEP 444가 가상 스레드를 설명한 그대로입니다.

> "Virtual threads are not faster threads — they do not run code any faster than platform threads. They exist to provide scale (higher throughput), not speed (lower latency)." ([JEP 444](https://openjdk.org/jeps/444))

기다리는 일이 병목일 때는 대수보다 커넥션 수와 스레드 모델이 먼저입니다. 대수를 늘리면 이 둘이 같이 늘어 빨라지지만 한 대에서 그 값만 바꿔도 같은 결과가 나옵니다. 두 경우 모두 4대 구성은 같은 처리량을 내면서 메모리를 2.6배 더 썼습니다.

## 5. 한 대가 죽으면 무엇이 달라질까?

CPU만 쓰는 요청을 초당 570건(처리 상한의 절반)씩 고정해서 보내고 30초에 앱 하나를 강제로 죽인 뒤 45초에 다시 띄웠습니다. A에서는 하나뿐인 앱이, B에서는 넷 중 하나가 죽습니다. A와 B를 세 번씩 돌렸습니다.

| 회차 | A 실패(전체 약 6만 8천 건 중) | B 실패 |
|---:|---:|---:|
| 1 | 9,158건 | 15,990건 |
| 2 | 9,175건 | 0건 |
| 3 | 9,788건 | 0건 |

![앱 하나를 15초 동안 죽였을 때 1대 구성과 4대 구성에서 실패한 요청 수](/uploads/theory/app-server-scale-out/one-instance-down.svg)

A는 세 번 모두 17~22초 동안 요청을 하나도 처리하지 못했습니다. 앱이 죽어 있던 15초에 다시 뜨는 시간이 더해진 길이입니다. 실패 응답 하나하나도 1초씩 걸렸습니다. 죽은 컨테이너는 연결을 거절하지 않고 응답 없이 끊기기 때문에 nginx가 연결 제한 시간 1초를 다 기다린 뒤에야 실패를 돌려줬습니다. 3회차는 같은 맥의 다른 작업으로 호스트 부하가 높던 때라 정상 지연으로 돌아오기까지 85초가 걸렸습니다.

B의 2 · 3회차는 실패가 0건이었습니다. nginx가 죽은 앱으로 가는 연결이 실패하면 그 요청을 다음 앱으로 다시 보내고 실패한 앱은 10초 동안 목록에서 뺍니다. 남은 3대가 초당 570건을 나눠 받는 동안 p95는 4~6ms로 거의 그대로였습니다. 처리 상한의 절반만 쓰고 있었으니 3대로도 남는 몫이 있었습니다.

1회차는 따로 봐야 합니다. 앱을 죽이기 전인 10~24초에 이미 p95가 5~9초까지 올라 있었고 실패도 그 무렵부터 나왔습니다. 원인은 찾지 못했습니다. 실험을 설계할 때 제외 기준을 정해 두지 않았기 때문에 표에서 빼지 않고 그대로 적었습니다. 이 회차도 앱이 죽어 있던 30~45초에는 실패가 0건이었고 실패는 앱을 죽이기 전과 다시 띄운 뒤에 났습니다.

다시 띄운 앱이 데워지는 동안의 흔들림도 보였습니다. B 2회차는 재기동 뒤 약 30초 동안 p95가 0.5~2.5초로 몇 차례 튀었습니다. 코어가 하나뿐인 JVM은 JIT 컴파일 스레드가 요청 처리와 같은 코어를 나눠 쓰니 데워지는 데 오래 걸립니다. 다만 3회차에서는 이 흔들림이 보이지 않아서 크기는 일정하지 않았습니다. 쿠버네티스 HPA 문서도 이 현상을 예로 들어 갓 뜬 파드의 CPU 사용량을 확장 판단에서 기본 5분 동안 뺍니다.

> "This command line option helps exclude misleading high CPU usage from initializing Pods (for example: Java apps warming up) in HPA scaling decisions." ([Kubernetes, Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/))

## 6. 그러면 앱 서버는 언제 늘릴까?

처리량만 보면 대수를 늘릴 이유가 약합니다. 같은 코어라면 CPU 일의 처리량은 같았고 기다리는 일의 처리량은 한 대 안의 커넥션 수와 스레드 모델로 똑같이 올릴 수 있었습니다. 대수를 늘려야 하는 이유는 5절에 있습니다. 한 대는 그 자체가 장애 단위이고 배포 단위입니다. 그 한 대를 재시작하는 동안 서비스 전체가 멈춥니다.

Stack Overflow의 2016년 구조 글이 이 판단을 잘 보여 줍니다. 하루 HTTP 요청 2억 9백만 건을 웹 서버 11대로 받았는데 같은 글에 성능만 보면 1대로도 된다는 문장이 있습니다.

> "we're down to needing only 1 web server. We have unintentionally tested this, successfully, a few times. To be clear: I'm saying it works. I'm not saying it's a good idea." ([Nick Craver, 2016](https://nickcraver.com/blog/2016/02/17/stack-overflow-the-architecture-2016-edition/))

1대로 돌아가는데도 11대를 두는 이유는 처리량 바깥에 있습니다. 실측을 바탕으로 정리하면 앱 서버 대수는 두 단계로 정하는 편이 맞습니다.

1. 최소 대수는 가용성으로 정합니다. 한 대가 빠져도 남은 대수가 피크를 받을 수 있어야 합니다. 대수를 N이라 하면 한 대가 빠질 때 나머지는 N/(N-1)배의 부하를 받습니다. 2대면 2배, 4대면 1.33배입니다. 배포 중에 한 대씩 내리는 경우도 같은 계산입니다.
2. 그 위로 늘리는 것은 측정한 병목이 CPU일 때만입니다. 요청이 DB나 바깥 API를 기다리고 있다면 먼저 풀 크기와 스레드 모델을 봅니다. 대수를 늘려 같은 효과를 얻으면 메모리와 DB 연결 수까지 함께 늘어납니다.

대수마다 내는 값도 함께 적어 둡니다. JVM 하나마다 고정 메모리가 듭니다(이 실험에서 같은 일에 2.6배). DB 연결 수는 대수 × 풀 크기로 늘어납니다. 새로 뜬 인스턴스는 데워지는 동안 느립니다. 세션처럼 메모리에 두던 상태는 Redis 같은 바깥 저장소로 옮겨야 합니다. 앱 서버가 대수로 늘기 쉬운 것은 이 값을 미리 치러 둔 덕분입니다.

## 범위와 한계

- 맥 한 대 위의 VM에서 잰 값입니다. VM의 vCPU가 맥의 성능 코어와 효율 코어 중 어디에 붙는지는 통제하지 못했습니다. 같은 맥에서 다른 작업이 돌던 시점에 B의 두 회차가 같은 조건의 다른 회차보다 25~31% 낮게 나왔습니다. 표의 중앙값은 바뀌지 않았고 회차 원자료에는 그대로 남아 있습니다.
- 요청은 병목이 하나씩만 있도록 만든 인공 부하입니다. 실제 요청은 CPU와 기다림이 섞여 있어서 어느 쪽이 먼저 차는지는 서비스마다 재야 합니다.
- 4코어까지만 비교했습니다. 코어가 수십 개인 기계에서는 한 JVM 안의 락 경합이나 GC가 다른 결과를 낼 수 있습니다.

## 참고

- [12-Factor App: Processes](https://12factor.net/processes), [Concurrency](https://12factor.net/concurrency)
- [美团点评容器平台实践 (2017)](https://tech.meituan.com/2017/01/23/mt-docker-practice.html)
- [阿里巴巴异地多活 (2017)](https://developer.aliyun.com/article/159566)
- [HikariCP: About Pool Sizing](https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing)
- [Apache Tomcat 10.1 HTTP Connector](https://tomcat.apache.org/tomcat-10.1-doc/config/http.html)
- [JEP 444: Virtual Threads](https://openjdk.org/jeps/444)
- [Spring Boot: Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
- [Nick Craver, Stack Overflow: The Architecture, 2016 Edition](https://nickcraver.com/blog/2016/02/17/stack-overflow-the-architecture-2016-edition/)
- [Kubernetes: Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)
