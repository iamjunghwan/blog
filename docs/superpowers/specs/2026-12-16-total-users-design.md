# 누적 사용자 수 설계

- 날짜: 2026-12-16
- 범위: blog (Next판) + GitHub Actions

## 목적

푸터에 이 블로그를 다녀간 누적 사용자 수를 `👥 12,345`로 보인다. 숫자는 GA4에서 가져온다.
사이트는 정적 그대로 두고, 빌드는 환경변수 없이 커밋된 파일만 읽는다.

## 결정 사항

| 항목 | 결정 |
|---|---|
| 숫자 | GA4 속성 `433431799`의 `totalUsers`, 기간 `2015-08-14`(API 최솟값) ~ `today` |
| 위치·형식 | 푸터, `👥 12,345` (세 자리 쉼표, `en-US` 고정 — 서버·브라우저 로케일 차이로 어긋나지 않게) |
| 화면 읽기 | ko `지금까지 다녀간 사람 12,345명`, en `12,345 visitors so far` — `sr-only`와 `title` |
| 갱신 | GitHub Actions 매일 03:00 KST(`cron: "0 18 * * *"`) + 손 실행(`workflow_dispatch`) |
| 커밋 | 값이 바뀐 날만 `content/stats.json`을 커밋·푸시한다 → Pages가 다시 빌드한다 |
| 인증 | 서비스 계정 JSON 키를 GitHub Secret `GA4_SA_KEY`에 둔다. 스크립트가 JWT를 직접 서명해 토큰을 받는다 (의존성 추가 없음) |
| 권한 | 서비스 계정은 GA4 속성 "뷰어", 범위 `analytics.readonly`만 |
| 봇 커밋 | GitHub Actions 봇이 커밋한다. "커밋 전 승인" 원칙의 예외로 사용자가 이 설계에서 승인했다 |

## 구성

```text
.github/workflows/stats.yml        매일 실행 → pnpm stats → 바뀌었으면 커밋·푸시
scripts/stats.ts                   GA4_SA_KEY로 토큰 → totalUsers → content/stats.json (바뀐 때만 씀)
app/lib/analytics/serviceAccount.ts  키 해석, JWT 서명, 토큰 교환 (fetch 주입, 순수 함수 위주)
app/lib/analytics/totalUsers.ts      runReport 요청 본문·응답 해석·호출, formatCount
app/lib/posts/load/repository.ts     STATS_FILE, loadSiteStats(file), siteStats()
content/stats.json                 { "totalUsers": 12345 }
components/Layout/RootShell.tsx    siteStats()를 읽어 Footer에 넘긴다
components/Layout/Footer.tsx       👥 숫자
app/lib/i18n/messages.ts           totalUsersLabel(formatted)
```

- `Footer`는 client 컴포넌트라 파일을 못 읽는다. 서버인 `RootShell`이 읽어 prop으로 넘긴다
- fs 접근은 기존 원칙대로 `repository.ts`에만 둔다 (`featured.json`과 같은 자리)

## 동작

### 스크립트 (`pnpm stats`)

1. `GA4_SA_KEY`(JSON 문자열)를 해석한다. `client_email`·`private_key`가 없으면 던진다
2. JWT(RS256, `kid`=`private_key_id`)를 만들어 `https://oauth2.googleapis.com/token`에서 access token을 받는다
   - claims: `iss`=client_email, `scope`=`https://www.googleapis.com/auth/analytics.readonly`, `aud`=토큰 주소, `iat`, `exp`=iat+3600
3. `POST https://analyticsdata.googleapis.com/v1beta/properties/433431799:runReport`
   - 본문 `{ dateRanges: [{ startDate: "2015-08-14", endDate: "today" }], metrics: [{ name: "totalUsers" }] }`
   - 응답 `rows[0].metricValues[0].value`(문자열)를 정수로. 행이 없으면 0
4. `content/stats.json`의 기존 값과 같으면 쓰지 않는다. 다르면 `{ "totalUsers": n }` + 줄바꿈으로 쓴다
5. 어느 단계든 실패하면 0이 아닌 코드로 끝난다 (워크플로 실패 → GitHub 메일 알림). 파일은 건드리지 않는다

### 빌드

- `loadSiteStats(file)`: 파일이 없으면 `null`. JSON이 아니거나 `totalUsers`가 0 이상 정수가 아니면 경고를 찍고 `null` (빌드는 멈추지 않는다)
- `null`이면 푸터에 숫자를 그리지 않는다
- 빌드된 HTML에 숫자가 들어간다 (정적). 다만 `Footer`는 마운트 뒤에 그려지는 기존 구조라 첫 HTML에는 푸터 자체가 없다

### 워크플로

- `permissions: contents: write`, `concurrency: stats`
- checkout → pnpm(packageManager) → Node 24.13.0 → `pnpm install --frozen-lockfile` → `pnpm stats`
- `git status --porcelain content/stats.json`이 비어 있으면 끝. 아니면 봇 이름으로 `📈 stats: 누적 사용자 수를 갱신한다` 커밋·푸시
  - 처음에는 파일이 아직 추적되지 않아 `git diff`로는 바뀐 것이 안 보인다. 그래서 `status --porcelain`을 쓴다

## 테스트 (`node:test`)

| 대상 | 확인 |
|---|---|
| `parseServiceAccountKey` | 정상, JSON 아님, 필드 빠짐 |
| `signJwt` | 생성한 RSA 키로 서명 → 공개키로 검증, header·claims 값 |
| `fetchAccessToken` | 요청 형식(form, grant_type, assertion), 실패 응답이면 던짐 |
| `totalUsersRequestBody` | 기간·지표 |
| `parseTotalUsers` | 정상, 행 없음 → 0, 숫자 아님 → 던짐 |
| `formatCount` | 0, 999, 1000, 12345, 1234567 |
| `loadSiteStats` | 정상, 파일 없음, 형식 틀림, 음수·소수 |
| `messages.totalUsersLabel` | ko·en |

## 사용자가 할 일

1. Google Cloud 프로젝트에서 Google Analytics Data API를 사용 설정한다
2. 서비스 계정을 만들고 JSON 키를 내려받는다
3. GA4 관리 → 속성 액세스 관리에서 서비스 계정 이메일을 "뷰어"로 추가한다
4. GitHub 저장소 Settings → Secrets and variables → Actions에 `GA4_SA_KEY`로 키 내용 전체를 넣는다
5. Actions 탭에서 `stats` 워크플로를 손으로 한 번 실행해 첫 값을 넣는다

## 하지 않는 것

- 글별 누적 조회수
- 실시간 갱신 (하루 한 번이면 충분하다)
- Workload Identity Federation (키 방식으로 결정)
