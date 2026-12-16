# 실시간 접속자 수

- 스펙: [2026-12-16-live-presence-design.md](../superpowers/specs/2026-12-16-live-presence-design.md)
- 계획: [2026-12-16-live-presence.md](../superpowers/plans/2026-12-16-live-presence.md)
- 브랜치: `worktree-feat+live-presence`

## 배경

블로그에 웹소켓으로 만들 만한 것을 찾다가 "지금 이 글을 읽는 사람 수"를 골랐다.
사이트는 완전 정적이라 서버가 따로 있어야 한다. Cloudflare Pages에 올리고 있어서 Workers + Durable Object로 만들었다.

## 결정

| 항목 | 결정 |
|---|---|
| 세는 대상 | 글 단위("지금 3명이 읽는 중")와 사이트 전체("7명 접속 중") 둘 다 |
| ko·en | slug가 같으면 합쳐 센다 |
| 표시 | 2명 이상일 때만. 혼자면 아무것도 안 보인다 |
| 서버 | DO 하나(`idFromName("live")`)에 모든 연결을 모은다. Hibernation API |
| slug 저장 | 태그가 아니라 연결별 첨부 데이터. 태그는 바꿀 수 없어 글을 옮길 때마다 다시 연결해야 하고, 그러면 전체 수가 깜빡인다 |
| 주소 | `wss://live.iaman.kr/ws` (커스텀 도메인), 로컬 `ws://localhost:8787/ws`. 환경변수 없이 hostname으로 고른다 |
| Origin | iaman.kr·localhost·127.0.0.1과 Origin 없음만 받는다. 없음을 받는 이유: 브라우저가 아닌 클라이언트는 어차피 위조할 수 있다 |
| 코드 위치 | 이 저장소 `worker/` (pnpm workspace 패키지). 메시지 형식 `worker/src/protocol.ts`를 블로그가 `@worker/*`로 가져온다 |
| 플랜 | Workers 무료. 속도·연결 수 제한은 두지 않는다. 남용되면 하루 한도가 차서 숫자만 사라진다 |

## 한 일

| 커밋 | 내용 |
|---|---|
| `7df7d3b` | `protocol.ts`: slug·Origin 검사, 메시지 해석, 수 계산 (순수 함수, 테스트 14개) |
| `4b94985` | `worker/` 패키지, `Presence` DO, Worker 진입점, `wrangler.jsonc`, 연기 검사 스크립트 |
| `da2e271` | 재연결 대기 시간(1s→30s, ±20%), 주소 고르기, 표시 조건, ko/en 문구 |
| `75ad55f` | `PresenceProvider`(레이아웃), `PostReaders`(글 메타 줄), `SiteOnline`(헤더) |
| `2096f03` | 리뷰 반영: 교체된 연결이 닫힐 때 숫자를 지우지 않음, 숨김 타이머 정리, 주석 정정, `worker/.dev.vars` 무시 |
| `ad1073d` | ping 30초 + 90초 넘게 소식 없는 연결 정리 (DO 알람 60초) |

구현은 태스크마다 서브에이전트가 하고, 태스크마다 리뷰, 끝에 브랜치 전체 리뷰를 받았다.

## 확인

- `pnpm test` 246개 통과 (기존 223 + 23)
- `tsc --noEmit`(루트·worker) 통과, `pnpm lint` 오류 0 (기존 경고 6)
- `pnpm build` 성공, 빌드된 HTML에 "읽는 중" 없음 (처음 값이 null)
- 폰트 서브셋 검사 통과. `scripts/fonts.ts`가 `messages.ts`도 훑어서 새 글자(읽·접·속)가 이미 들어 있었다
- `pnpm --filter worker smoke` (wrangler dev 상대) 10개 모두 ok
  - 혼자 접속 `{site:1}`, ping에 pong, 같은 글 2명, 글 이동, 잘못된 메시지 무시, 나간 뒤 감소
- curl: `/` 404, `/ws`(업그레이드 아님) 426, 다른 Origin 403
- 브라우저 (사용자 확인, 로컬)
  1. 같은 글 탭 2개 → "지금 2명이 읽는 중", 헤더 "2명 접속 중"
  2. 한 탭 다른 글로 이동 → 글 숫자 사라짐, 헤더 그대로
  3. 탭 닫기 → 숫자 모두 사라짐
  4. ko·en 같은 글 → 둘 다 2
  5. 탭 30초 숨김 → 남은 탭 숫자 사라짐, 돌아오면 복귀
  6. Worker 끄기 → 숫자만 사라지고 글은 그대로, 다시 켜면 "2명 접속 중" 복귀

## 남겨 둔 것

리뷰에서 나왔지만 고치지 않은 것. 이 규모에서는 영향이 없다고 봤다.

- 글을 옮긴 직후 앞 글 숫자가 한 번 오가는 시간만큼 보일 수 있다. 서버 메시지에 slug가 없어서다. 고치려면 프로토콜에 slug를 실어야 한다
- 끊긴 연결은 최악 150초(90초 + 알람 60초) 동안 수에 남는다
- 알람이 돌 때마다 값이 같아도 모두에게 보낸다 (1분에 한 번)
- 열린 웹소켓 때문에 일부 브라우저에서 뒤로 가기 캐시(bfcache)를 못 쓸 수 있다. 확인은 안 했다
- Pages 미리보기(`*.pages.dev`)는 운영 Worker에 붙다가 Origin 403을 받고 30초마다 다시 시도한다. 숫자만 안 보인다
- `[::1]`·`0.0.0.0`으로 띄운 로컬은 운영 주소로 붙는다

## 배포 순서

1. main 작업 폴더의 커밋 안 된 `pnpm-workspace.yaml`·`docs/worklog/2026-12-07-dependency-audit.md` 수정을 먼저 정리한다.
   main에 있는 같은 스펙·계획 파일(커밋 안 됨)도 브랜치에 들어 있으니 지운다
2. 브랜치를 푸시해 Cloudflare Pages 미리보기 빌드를 본다. `worker/`가 workspace에 들어가 루트 `pnpm install`이 wrangler·workerd도 설치한다.
   빌드가 통과하는지, 시간이 얼마나 늘었는지 여기에 적는다
3. main에 합친다 → `pnpm test` → `pnpm build`
4. `pnpm --filter worker exec wrangler login` (한 번)
5. `pnpm --filter worker run deploy` → `live.iaman.kr` 커스텀 도메인이 붙는다 (iaman.kr이 Cloudflare DNS에 있어야 한다)
6. 블로그 푸시 → Pages 배포
7. 운영에서 확인
   - 두 기기로 같은 글을 열어 "2명"
   - 탭 하나를 2분 넘게 두어도 다시 연결되지 않는지 (ping이 연결을 붙잡는지)
   - Cloudflare 대시보드에서 DO 하루 요청 수. 무료 한도는 요청 100,000/일, duration 13,000 GB-s/일 (DO 가격 문서 2026-12-11 수정본)

## 배포 (2026-12-16)

- `pnpm --filter worker deploy`는 pnpm 자체의 `deploy` 명령이 잡혀 실패했다 (`ERR_PNPM_INVALID_DEPLOY_TARGET`). 스크립트는 `run`을 붙여 `pnpm --filter worker run deploy`로 돌린다
- wrangler 4.173.1로 `iaman-live`를 올렸다. 바인딩 `env.PRESENCE (Presence)`, 커스텀 도메인 `live.iaman.kr`이 바로 붙었다
- 운영 확인
  - curl: `/` 404, `/ws`(업그레이드 아님) 426, 다른 Origin 403
  - `LIVE_URL=wss://live.iaman.kr/ws node worker/scripts/smoke.mjs` 10개 모두 ok
- Pages 미리보기(`feat/live-presence`) 빌드는 통과했다. 빌드 시간 비교는 GitHub 체크에 소요 시간이 남지 않아 대시보드에서 따로 본다

## 배포 뒤 손본 것

- 운영에서 두 기기로 "지금 2명이 읽는 중"이 나오는 것을 사용자가 확인했다
- 모바일 헤더(640px 미만)에도 접속자 수를 넣었다 (`439814b`). 자리가 좁아 초록 점과 숫자만 보인다(🟢 7). 문구 "7명 접속 중"은 화면 읽기 프로그램용 `sr-only`와 `title`로 남겼다
- 글 메타 줄의 "지금 N명이 읽는 중"은 모바일에서도 문구 그대로 둔다
- 원격 `feat/live-presence` 브랜치를 지웠다
