# 실시간 접속자 수 설계

- 날짜: 2026-12-16
- 범위: blog (Next판) + `worker/` (Cloudflare Worker)

## 목적

지금 같은 글을 읽는 사람 수와 사이트 전체 접속자 수를 실시간으로 보여 준다. 웹소켓으로 만든다.
사이트는 정적 그대로 두고, 접속자 서버가 없거나 죽어도 숫자만 사라지게 한다.

## 결정 사항

| 항목 | 결정 |
|---|---|
| 세는 대상 | 글 단위("지금 3명이 읽는 중")와 사이트 전체("7명 접속 중") 둘 다 |
| ko·en | slug가 같으면 같은 글로 합쳐 센다 |
| 표시 조건 | 2 이상일 때만. 1 이하·연결 없음이면 아무것도 그리지 않는다 |
| 사람 구분 | 하지 않는다. 탭 하나가 1명이다 (식별자를 두지 않는다) |
| 서버 | Cloudflare Worker + Durable Object 하나(`idFromName("live")`), Hibernation API |
| 코드 위치 | 이 저장소 `worker/` 폴더, pnpm workspace 패키지 |
| 주소 | `wss://live.iaman.kr/ws` (커스텀 도메인). 로컬은 `ws://localhost:8787/ws` |
| 저장 | 없음. 열린 연결 목록이 곧 상태다 |
| 테스트 | 순수 함수만 `node:test`. DO는 `wrangler dev`로 수동 확인 |

## 구성

```text
worker/
  package.json                  name "worker", wrangler devDependency, scripts dev·deploy
  wrangler.jsonc                DO 바인딩 PRESENCE, new_sqlite_classes 마이그레이션, live.iaman.kr
  tsconfig.json
  src/index.ts                  Worker: 경로·Origin·업그레이드 검사 후 DO로 넘긴다
  src/presence.ts               Durable Object Presence
  src/protocol.ts               메시지 타입·해석·slug 검사·수 계산 (순수 함수, 블로그와 공유)
  src/protocol.test.ts

app/lib/presence/
  backoff.ts                    재연결 대기 시간 (순수 함수)
  backoff.test.ts
  endpoint.ts                   hostname → 접속 주소 (순수 함수)
  endpoint.test.ts

components/Presence/
  PresenceProvider.tsx          client. 웹소켓 하나를 관리하고 { site, post }를 context로 준다
  SiteOnline.tsx                헤더의 "7명 접속 중"
  PostReaders.tsx               글 메타 줄의 "지금 3명이 읽는 중"
```

- 블로그는 `protocol.ts`에서 타입과 `parseServerMessage`만 가져온다. 경로는 루트 `tsconfig.json`의 `paths`에 `@worker/*` → `worker/src/*`를 더해 쓴다
- `protocol.ts`는 Workers 전용 API를 쓰지 않아 양쪽에서 돈다
- 루트 `tsconfig.json`은 `worker/`를 `exclude`한다. Workers 타입(`DurableObject` 등)은 `worker/tsconfig.json`에서만 읽는다

## 메시지

클라이언트 → 서버

```json
{ "slug": "localstorage-can-fail" }
{ "slug": null }
```

- 연결이 열린 직후 한 번, 그리고 보고 있는 글이 바뀔 때마다 보낸다
- slug는 `^[a-z0-9-]{1,100}$`. 아니면 서버가 무시한다

서버 → 클라이언트

```json
{ "site": 7, "post": 3 }
{ "site": 7 }
```

- slug가 없는 연결은 `post`를 받지 않는다

## 서버

### Worker (`src/index.ts`)

| 조건 | 응답 |
|---|---|
| 경로가 `/ws`가 아님 | 404 |
| `Upgrade: websocket`이 아님 | 426 |
| Origin이 있는데 `https://iaman.kr`, `http://localhost[:port]`, `http://127.0.0.1[:port]`가 아님 | 403 |

Origin이 없는 요청은 받는다. 브라우저는 늘 보내고, 브라우저가 아닌 클라이언트는 어차피 값을 위조할 수 있다. 이 검사는 다른 사이트가 붙는 것만 막는다.
| 그 밖 | `env.PRESENCE.get(env.PRESENCE.idFromName("live")).fetch(request)` |

### Durable Object (`src/presence.ts`)

- `fetch`: `WebSocketPair`를 만들고 `ctx.acceptWebSocket(server)`, 첨부 데이터 `{ slug: null }`. 101로 응답
- 생성자에서 `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"))`. ping은 DO를 깨우지 않는다
- `webSocketMessage(ws, msg)`:
  1. 문자열이 아니거나 200바이트를 넘으면 무시
  2. `parseClientMessage`로 해석. 실패하면 무시
  3. 이전 slug와 같으면 무시
  4. 첨부 데이터를 새 slug로 바꾸고 알린다
- `webSocketClose` / `webSocketError`: 그 연결을 빼고 다시 세서 알린다. 닫힌 연결이 `getWebSockets()`에 아직 남아 있을 수 있어 직접 제외한다
- 알리기: `getWebSockets()`의 첨부 데이터로 `countPresence(slugs)`를 계산하고, 각 연결에 자기 slug에 맞는 메시지를 보낸다. `send`가 던지면 무시한다

### 수 계산 (`countPresence`)

- 입력: 연결마다의 slug 목록 (`(string | null)[]`)
- 출력: `{ site: number, bySlug: Map<string, number> }`
- 연결 한 바퀴로 끝난다. 이 블로그 규모에서는 충분하다

## 클라이언트

### PresenceProvider

- `RootShell`의 `ThemeProvider` 안쪽에서 Header·본문·Footer를 감싼다
- 상태: `{ site: number | null, post: number | null }`, 현재 slug(`PostReaders`가 등록)
- 연결 주소: `endpointFor(location.hostname)` — `localhost`·`127.0.0.1`이면 `ws://localhost:8787/ws`, 아니면 `wss://live.iaman.kr/ws`
- 열리면 현재 slug를 보낸다. slug가 바뀌면 열려 있을 때만 보낸다 (닫혀 있으면 다음 연결 때 보낸다)
- 끊기면 `backoffDelay(attempt)`: 1s·2s·4s… 최대 30s, ±20% 무작위. 연결되면 attempt를 0으로
- 탭이 숨겨지고 30초가 지나면 닫는다. 다시 보이면 바로 연결한다. 숨겨진 동안은 재연결하지 않는다
- `WebSocket`이 없는 환경이면 아무것도 하지 않는다
- 연결이 없으면 `site`·`post`를 `null`로 돌린다 (오래된 숫자를 보여 주지 않는다)

### 표시

| 컴포넌트 | 위치 | ko | en |
|---|---|---|---|
| `PostReaders slug` | `ArticleMeta` 날짜·태그 줄 끝 | 지금 3명이 읽는 중 | 3 reading now |
| `SiteOnline` | `Header` 데스크톱 메뉴 묶음 (`sm` 미만에서는 묶음째 숨겨진다) | 7명 접속 중 | 7 online |

- 둘 다 `shouldShow(n)`(n ≥ 2, `app/lib/presence/display.ts`)일 때만 그린다. 앞에 초록 점을 둔다
- `PostReaders`는 마운트 때 slug를 Provider에 등록하고 언마운트 때 지운다. 경로를 해석하지 않는다
- 문구는 `app/lib/i18n/messages.ts`에 함수로 더한다 (`postReaders(n)`, `siteOnline(n)`)
- 빌드된 HTML에는 아무것도 들어가지 않는다 (처음 값이 `null`)

## 테스트

`node:test` + tsx. `pnpm test` 경로에 `worker/**/*.test.ts`를 더한다.

| 대상 | 확인 |
|---|---|
| `parseClientMessage` | 정상 slug, null, 형식 틀림, JSON 아님, slug 키 없음, 추가 키 |
| `isValidSlug` | 허용 문자, 대문자·공백·`/`·빈 문자열·101자 |
| `parseServerMessage` | site만, site+post, 음수·소수·문자열·문자열 아닌 입력 |
| `isAllowedOrigin` | iaman.kr, localhost·127.0.0.1(포트 유무), 없음, http iaman.kr, 비슷한 도메인 |
| `countPresence` | 빈 목록, null만, 섞인 slug |
| `messageFor` | slug 있는 연결은 `post` 포함, 없는 연결은 `site`만 |
| `backoffDelay` | 증가, 상한 30s, 무작위 범위 |
| `endpointFor` | localhost, 127.0.0.1, iaman.kr |
| `shouldShow` | 0·1·2·null |

수동 확인 (`pnpm --filter worker dev` + `pnpm dev`):

1. 같은 글 탭 2개 → 둘 다 "2명", 헤더 "2명"
2. 한 탭을 다른 글로 이동 → 글 숫자 사라짐, 헤더 "2명" 그대로 (깜빡이지 않음)
3. 탭 하나 닫기 → 모든 숫자 사라짐
4. ko·en 같은 글 → "2명"
5. 탭 숨기고 30초 → 다른 탭 숫자 감소, 다시 보이면 복귀
6. wrangler 끄기 → 숫자 사라짐, 콘솔에 반복 오류 외 영향 없음. 다시 켜면 복귀

## 배포

- `pnpm --filter worker run deploy` (wrangler). 블로그(Pages)와 따로 배포한다. Worker를 먼저 올린다
- 사용자가 `wrangler login`을 한 번 해야 한다. 배포는 사용자 승인 후
- iaman.kr이 Cloudflare DNS에 있어야 커스텀 도메인이 붙는다
- 무료 플랜 한도는 배포 전에 확인한다

## 하지 않는 것

- 반응 이모지
- 같은 사람의 여러 탭을 1명으로 합치기
- 실제로 있는 글인지 확인
- 접속 기록·통계 저장
- `@cloudflare/vitest-pool-workers` 통합 테스트

## 선행 작업

- `pnpm-workspace.yaml`에 커밋하지 않은 수정(overrides 주석 정정)이 있다. `packages:`를 더하기 전에 사용자가 커밋할지 정한다

## 추가: 연결 유지 ping과 끊긴 연결 정리 (2026-12-16, 브라우저 확인 후)

리뷰에서 잠든 휴대폰처럼 반쯤 끊긴 연결이 수에 오래 남을 수 있다는 지적이 나왔다. 계정은 무료 플랜이라 속도·연결 수 제한은 두지 않는다 (남용되면 한도가 차서 숫자만 사라진다).

| 항목 | 결정 |
|---|---|
| 클라이언트 | 연결이 열려 있는 동안 `PING_INTERVAL_MS`(30초)마다 문자열 `ping`을 보낸다. 답 `pong`은 서버 메시지로 해석되지 않아 버려진다 |
| 서버 응답 | 기존 `setWebSocketAutoResponse("ping","pong")`. DO를 깨우지 않는다 |
| 끊긴 연결 판단 | 마지막 ping(`getWebSocketAutoResponseTimestamp`), 없으면 연결 시각(첨부 데이터 `connectedAt`)이 `STALE_AFTER_MS`(90초)보다 오래되면 끊긴 것으로 본다 |
| 정리 | 셀 때마다 끊긴 연결을 `close(1001)`하고 수에서 뺀다. 연결이 남아 있으면 DO 알람을 60초 뒤로 걸어 다시 센다 (최대 하루 1,440번) |
| 순수 함수 | `isStale(lastSeenMs, nowMs)`, 상수 `PING_INTERVAL_MS`·`STALE_AFTER_MS`·`SWEEP_INTERVAL_MS`는 `protocol.ts` |
