# 누적 사용자 수 (푸터 👥)

푸터의 `👥 179`가 어디서 오는지, 어떻게 매일 바뀌는지 정리한다.
작업 과정은 [worklog/2026-12-16-total-users.md](worklog/2026-12-16-total-users.md), 설계는 [superpowers/specs/2026-12-16-total-users-design.md](superpowers/specs/2026-12-16-total-users-design.md)에 있다.

## 1. 한눈에 보기

하루 한 번 GitHub Actions가 GA4에서 숫자를 받아 파일로 커밋한다. 사이트는 빌드할 때 그 파일을 읽는다.
방문자가 페이지를 열 때 GA4를 부르지 않는다 — 완전 정적 사이트 원칙 그대로다.

```text
 ┌──────────────────── 매일 03:00 KST (GitHub Actions) ────────────────────┐
 │                                                                        │
 │  .github/workflows/stats.yml                                           │
 │     │  env: GA4_SA_KEY  ← GitHub Secret (서비스 계정 JSON 키)             │
 │     ▼                                                                  │
 │  pnpm stats  (scripts/stats.ts)                                        │
 │     │                                                                  │
 │     │ ① 키로 JWT 서명 (serviceAccount.ts, node:crypto RS256)             │
 │     ├──────────────────────────► oauth2.googleapis.com/token           │
 │     │◄────────────── access token ─┘                                   │
 │     │                                                                  │
 │     │ ② runReport: totalUsers, 2015-08-14 ~ today (totalUsers.ts)      │
 │     ├──────────────────────────► GA4 Data API (속성 433431799)           │
 │     │◄────────────── 179 ──────────┘   서비스 계정 = 뷰어 권한              │
 │     ▼                                                                  │
 │  content/stats.json  { "totalUsers": 179 }                             │
 │     │  값이 그대로면 여기서 끝                                               │
 │     ▼  바뀌었으면                                                         │
 │  git commit "📈 stats: …" → pull --rebase → push main                  │
 └─────┼──────────────────────────────────────────────────────────────────┘
       │ main에 새 커밋
       ▼
 ┌──────────────── Cloudflare Pages (빌드) ───────────────┐
 │  pnpm build (output: "export")                       │
 │     │                                                │
 │  repository.ts  siteStats()  ← stats.json 읽기         │
 │     │  파일 없음/형식 오류 → null (빌드는 계속)               │
 │     ▼                                                │
 │  RootShell → <Footer totalUsers={179} />             │
 │     ▼                                                │
 │  out/ 정적 HTML (숫자가 빌드 결과에 들어감)                  │
 └─────┼────────────────────────────────────────────────┘
       ▼
 ┌──────── 방문자 브라우저 ───────┐
 │  푸터:  👥 179               │   런타임 요청 없음
 │  스크린리더/title:             │
 │   "지금까지 다녀간 사람 179명"   │
 └─────────────────────────────┘
```

- 값이 같은 날은 커밋하지 않는다 → Pages 빌드도 돌지 않는다
- 서비스 계정 키는 GitHub Secret에만 있다. 그 계정은 GA4 읽기(뷰어) 권한뿐이다
- GA4 호출이 실패하면 워크플로만 실패한다. `stats.json`은 그대로라 어제 숫자가 계속 보인다
- 파일이 아예 없으면 푸터에 숫자를 그리지 않는다

## 2. 파일

| 파일 | 역할 |
|---|---|
| [.github/workflows/stats.yml](../.github/workflows/stats.yml) | 매일 실행, 바뀌면 커밋·푸시 |
| [scripts/stats.ts](../scripts/stats.ts) | `pnpm stats`. 토큰 → GA4 → `stats.json` 순서로 부른다 |
| [app/lib/analytics/serviceAccount.ts](../app/lib/analytics/serviceAccount.ts) | 키 해석, JWT 서명, 토큰 받기 |
| [app/lib/analytics/totalUsers.ts](../app/lib/analytics/totalUsers.ts) | GA4 `runReport` 요청·응답 해석, 숫자 형식 |
| [content/stats.json](../content/stats.json) | 결과. 봇이 커밋한다 |
| [app/lib/posts/load/repository.ts](../app/lib/posts/load/repository.ts) | `siteStats()` — 빌드 때 `stats.json`을 읽는다 |
| [components/Layout/Footer.tsx](../components/Layout/Footer.tsx) | `👥 N`을 그린다 |

## 3. 워크플로 (`stats.yml`)

### 언제 도나

```yaml
on:
  schedule:
    - cron: "0 18 * * *" # 03:00 KST
  workflow_dispatch:
```

- cron은 UTC 기준이다. UTC 18:00 = 다음 날 03:00 KST
- GitHub가 바쁘면 늦게 돈다. 첫 정기 실행은 08:39 KST에 돌았다. 하루 한 번이라 문제없다
- `workflow_dispatch`는 Actions 화면의 "Run workflow" 버튼이다

### 권한과 동시 실행

```yaml
permissions:
  contents: write
concurrency:
  group: stats
  cancel-in-progress: false
```

- 자동으로 주어지는 `GITHUB_TOKEN`에 저장소 쓰기만 준다. 없으면 `git push`가 거부된다
- 정기 실행 중에 버튼을 눌러도 동시에 돌지 않는다. 나중 것이 기다렸다가 돈다

### 단계

| 단계 | 하는 일 |
|---|---|
| `actions/checkout@v7` | 저장소를 받는다. `ref: main`이라 버튼에서 다른 브랜치를 골라도 늘 main을 받는다 (`ref`가 없으면 실행시킨 브랜치를 받는다) |
| `pnpm/action-setup@v6` | pnpm 설치. 버전은 `package.json`의 `packageManager`(10.28.2) |
| `actions/setup-node@v7` | Node 24.13.0 설치, pnpm 저장소 캐시 |
| `pnpm install --frozen-lockfile` | lock 파일 그대로 설치. 다르면 실패 |
| `pnpm stats` | 이 단계에만 `GA4_SA_KEY`를 환경변수로 넘긴다 |
| 바뀌었으면 커밋 | 아래 |

```bash
if [ -z "$(git status --porcelain content/stats.json)" ]; then
  echo "바뀐 것 없음"; exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add content/stats.json
git commit -m "📈 stats: 누적 사용자 수를 갱신한다"
git pull --rebase
git push
```

- `git diff`가 아니라 `git status`를 본다. 첫 실행 때는 파일이 새 파일이라 `diff`에 안 보인다
- 작성자가 봇이라 GitHub 잔디(기여도)에는 찍히지 않는다. 잔디는 본인 계정 이메일로 된 커밋만 센다
- `git pull --rebase`: 실행 중에 main에 다른 커밋이 들어와도 그 위로 옮겨 푸시한다
- 푸시가 main에 들어가면 Cloudflare Pages가 다시 빌드한다. `GITHUB_TOKEN`으로 한 푸시도 배포가 도는 것을 확인했다

## 4. `uses:` 읽는 법

```text
uses:  actions / checkout     @ v7
uses:  pnpm    / action-setup @ v6
       ───────   ────────────   ──
       소유자      저장소 이름      태그
```

- 둘 다 `github.com/<소유자>/<저장소>`의 그 태그를 받아 실행한다
- `actions`는 GitHub 공식 조직 이름이다. 키워드가 아니다
- `pnpm/action-setup`은 pnpm 팀 저장소 이름이 `action-setup`일 뿐이다

| `uses:` | 저장소 | 만든 곳 |
|---|---|---|
| `actions/checkout@v7` | github.com/actions/checkout | GitHub |
| `actions/setup-node@v7` | github.com/actions/setup-node | GitHub |
| `pnpm/action-setup@v6` | github.com/pnpm/action-setup | pnpm 팀 |

### action.yml은 명세서다

각 저장소 루트의 `action.yml`이 입력(`inputs`)·출력(`outputs`)과 실행할 파일(`runs`)을 정한다.
실제 일은 `runs.main`이 가리키는 JS(`dist/…`, 원본은 `src/`)가 한다.

**pnpm/action-setup** ([action.yml](https://github.com/pnpm/action-setup/blob/v6/action.yml), [src/index.ts](https://github.com/pnpm/action-setup/blob/v6/src/index.ts))

```ts
runMain:  입력 읽기 → pnpm 설치 → 출력 기록 → (cache면) 캐시 복원 → (run_install이면) pnpm install
runPost:  안 쓰는 패키지 정리 → 캐시 저장   // 작업이 끝난 뒤
```

- 버전은 `with: version` → `package.json`의 `devEngines.packageManager` → `packageManager` 순으로 찾는다
- `version`과 `packageManager`가 둘 다 있고 다르면 오류
- 저장소 파일이 없으면 실패한다 → checkout이 먼저 와야 한다
- 설치: 액션 안의 lock 파일로 `npm ci`(부트스트랩 pnpm, 해시 검증) → PATH·`PNPM_HOME` 등록 → `pnpm self-update <버전>`
- 이 워크플로는 `with:`를 주지 않아 캐시·install은 하지 않는다. 캐시는 setup-node가 맡는다

**actions/setup-node** ([action.yml](https://github.com/actions/setup-node/blob/v7/action.yml))

| 입력 | 이 워크플로 |
|---|---|
| `node-version` | `24.13.0` |
| `cache` | `pnpm` — npm이 아니면 직접 적어야 켜진다 |
| `cache-dependency-path` | 비움 → `pnpm-lock.yaml`로 캐시 키를 만든다 |
| `node-version-file` | 안 씀. `.nvmrc`·`package.json`에서 버전을 읽게 할 수 있다 |

- `main`: Node 설치, 캐시 복원 / `post`(작업 끝난 뒤, 성공했을 때만): 캐시 저장
- `cache: pnpm`은 `pnpm store path`로 캐시 폴더를 알아낸다 → pnpm/action-setup이 먼저 와야 한다

## 5. GA4에서 숫자 받기

통신은 두 번이다. 토큰 서버에서 출입증을 받고, 그걸로 GA4에 묻는다.

```text
① JWT 만들기 (base64url + 개인키 서명)
     │ POST
     ▼
   https://oauth2.googleapis.com/token        → access token (1시간)
     │
② Authorization: Bearer <token>
     │ POST
     ▼
   https://analyticsdata.googleapis.com/v1beta/properties/433431799:runReport
                                              → { "value": "179" }
```

### ① 토큰 받기 (`serviceAccount.ts`)

JWT는 `헤더.내용.서명` 세 덩어리다.

| 덩어리 | 내용 | 만드는 법 |
|---|---|---|
| 헤더 | `{ alg: "RS256", typ: "JWT", kid }` | JSON → base64url |
| 내용 | `iss` 서비스 계정 이메일, `scope` analytics 읽기, `aud` 토큰 서버 주소, `iat`·`exp` 1시간 | JSON → base64url |
| 서명 | 앞 둘을 키 JSON의 `private_key`로 서명 | `createSign("RSA-SHA256")` |

- base64url은 암호화가 아니다. JSON을 HTTP에 실을 수 있는 글자로 바꿀 뿐이고 누구나 풀어 볼 수 있다
- 보안은 서명이 맡는다. Google은 이 서비스 계정의 공개키로 서명을 확인한다. 개인키가 있어야 맞는 서명을 만들 수 있고, 내용을 바꾸면 서명이 깨진다
- URL을 인코딩하는 게 아니다. `aud`의 주소는 "이 증명서는 이 서버에 낸다"는 표시다
- 토큰 서버에 `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`, `assertion=<JWT>`로 보내면 access token이 온다

### ② 누적 사용자 수 받기 (`totalUsers.ts`)

```json
{
  "dateRanges": [{ "startDate": "2015-08-14", "endDate": "today" }],
  "metrics": [{ "name": "totalUsers" }]
}
```

- 2015-08-14는 GA4가 받는 가장 이른 날짜다. 사실상 "처음부터 지금까지"
- 차원(`dimensions`)이 없어 숫자 하나만 온다: `{ "rows": [{ "metricValues": [{ "value": "179" }] }] }`
- 값은 문자열로 온다 → 숫자로 바꾼다. `rows`가 없으면 0, 숫자가 아니거나 음수면 오류
- 실패하면 `GA4 조회 실패: <상태> <본문>`을 던지고 워크플로가 멈춘다
- `fetch`를 인자로 받아 테스트에서 네트워크 없이 검사한다

## 6. 처음 설정 (이미 끝남)

1. Google Cloud 프로젝트 `iaman-blog-analytics`
   - "Google Analytics Data API" 사용 설정
   - 서비스 계정 `blog-stats-reader@iaman-blog-analytics.iam.gserviceaccount.com` 생성, JSON 키 발급
2. GA4 속성(433431799)에 서비스 계정을 **뷰어**로 추가
3. GitHub Secret `GA4_SA_KEY`에 키 JSON 전체. 키 파일은 저장소에 두지 않는다
4. Actions에서 `stats` 수동 실행 → `content/stats.json` 생성

### GA4 화면에서 서비스 계정이 안 들어갈 때

속성·계정 액세스 관리 어디서 넣어도 "이메일이 Google 계정과 일치하지 않습니다"가 떴다.
Admin API로 직접 넣으면 된다. [properties.accessBindings.create](https://developers.google.com/analytics/devguides/config/admin/v1/rest/v1alpha/properties.accessBindings/create) 문서의 "Try this method"에서:

- `parent`: `properties/433431799`
- body:
  ```json
  {
    "user": "blog-stats-reader@iaman-blog-analytics.iam.gserviceaccount.com",
    "roles": ["predefinedRoles/viewer"]
  }
  ```
- Google OAuth 2.0으로 GA4 관리자 계정 로그인 → Execute → 200이면 성공 (409는 이미 있음)

## 7. 운영 메모

- **로컬에서 커밋하기 전에 `git pull`.** 봇이 main에 커밋하므로 그냥 푸시하면 거절될 수 있다
- **손으로 갱신**: Actions → stats → Run workflow
- **실패 알림**: 워크플로가 실패하면 GitHub가 메일을 보낸다. 흔한 원인
  - 403: 서비스 계정의 GA4 권한이 빠졌다
  - 토큰 발급 실패: 키가 폐기됐다 → 새 키를 발급해 Secret을 바꾼다
- **cron 자동 중지**: 저장소에 60일 동안 활동이 없으면 GitHub가 정기 실행을 멈출 수 있다. 멈추면 Actions에서 다시 켠다
- **액션 태그**: `@v6` 같은 태그가 지워지면 "Set up job"에서 바로 실패한다(사이트는 그대로, 갱신만 멈춤). 태그가 다른 커밋으로 옮겨지면 그 코드를 실행한다 — 이 워크플로는 Secret과 쓰기 권한을 갖고 있다. 커밋 SHA로 고정하고 Dependabot(`github-actions`)으로 올리는 방법이 있다. 아직 적용하지 않았다
- **로컬 실행**: `GA4_SA_KEY='<키 JSON>' pnpm stats`. 키를 셸 기록이나 파일에 남기지 않게 주의한다
