---
slug: dependabot-alerts-cleanup
title: "Dependabot 경고, 한 달 뒤 다시 보니 0건으로 줄일 수 있었다"
date: 2026-12-07
tags: ["npm", "nextjs"]
draft: true
---

# Dependabot 경고, 한 달 뒤 다시 보니 0건으로 줄일 수 있었다

---

한 달 전 [Dependabot 경고 84개, 실제로 위험한 건 몇 개일까](/dependabot-alerts)를
썼다. 결론은 **"남은 경고는 그대로 둔다"** 였다. 전이 의존성이라 부모 패키지가
올려 주기 전에는 손댈 수 없고, `overrides`를 쌓아 숫자를 0으로 만드는 건 남는
장사가 아니라고 썼다. 그때 `pnpm audit`은 92건에서 83건까지만 줄었다.

12월 7일, Security 탭의 Dependabot 경고는 **Open 87건**이었다. 로컬 `pnpm audit`은
다시 92건이었다.

```text
92 vulnerabilities found
Severity: 8 low | 39 moderate | 44 high | 1 critical
```

이번에는 하루 만에 **0건**이 됐다. `overrides`는 2건만 썼다. 나머지는 lock을
범위 안에서 갱신하고, 낡은 lint 설정을 맞추는 것으로 풀렸다.

그래서 먼저 물어야 했다. **한 달 전엔 왜 못 없앤다고 했을까.** 이 글은 그
답과, 0건으로 만든 과정, 그리고 결과물이 그대로인지 확인한 기록이다. 중간에 경고
메시지 하나를 잘못 읽은 일도 있어서 그것까지 적는다.

## 1. 경고는 어디서 왔나

경고 하나하나에는 `Transitive` 또는 `Direct` 표시가 붙고, 아래에
`Detected in <패키지> (npm) · pnpm-lock.yaml`이 적힌다. 눈에 띈 경고는 대부분
`Transitive`였다.
`package.json`에 내가 적은 패키지가 아니라, 그 패키지가 끌고 온 패키지라는 뜻이다.

눈에 띈 경고는 이런 것들이었다.

| 패키지 | 경고 | 표시 |
|---|---|---|
| cross-spawn | Command injection on Windows when spawning batch files (Critical) | Transitive |
| postcss | Arbitrary file read via sourceMappingURL (High) | **Direct** |
| markdown-it | Quadratic complexity in smartquotes (High) | **Direct** |
| flatted | Prototype Pollution via parse() | Transitive |
| minimatch, brace-expansion | ReDoS·DoS | Transitive |
| undici | WebSocket DoS | Transitive |
| js-yaml | maxTotalMergeKeys CPU | Transitive |

`pnpm audit --json`의 `paths`로 문제 패키지 18개가 어느 직접 의존성에서
들어왔는지 거꾸로 따라가 봤다.

| 들여온 직접 의존성 | 문제 패키지 |
|---|---|
| eslint, eslint-config-next, @eslint/eslintrc | cross-spawn, flatted, minimatch, picomatch, ajv, @eslint/plugin-kit, @humanfs/node, js-yaml, brace-expansion |
| tailwindcss, postcss, @tailwindcss/typography | glob, nanoid, yaml, postcss, postcss-selector-parser, minimatch, brace-expansion |
| next | source-map-js, baseline-browser-mapping |
| cheerio | undici |
| gray-matter | js-yaml |
| markdown-it | markdown-it |

**절반은 lint 도구에서 왔다.** 그런데 그 lint 도구들이 이상한 자리에 있었다.
`eslint`, `eslint-config-next`, `@eslint/eslintrc`가 `devDependencies`가 아니라
`dependencies`에 들어 있었고, `eslint-config-next`는 15.1.6이었다. `next`는 이미
16.4.6인데 말이다.

경고가 쌓인 이유도 하나 짚어 둔다. GitHub 문서에 따르면 Dependabot은 정해진
주기로 스캔하지 않는다. 기본 브랜치에 의존성을 바꾸는 커밋이 올라올 때, 그리고
**새 advisory가 데이터베이스에 추가될 때** 저장소를 다시 본다. 코드를 한 줄도
안 고쳐도 경고는 늘어난다. 예컨대 cross-spawn advisory는 GitHub Advisory
Database에 2026-12-01에 올라왔다.

## 2. 한 달 전 판단은 맞았나

### 고친 버전은 이미 나와 있었다

10월 글을 쓸 때와 이번 정리 직전의 lock은 문제 패키지 버전이 같았다. flatted
3.3.3, minimatch 3.1.2, eslint-config-next 15.1.6 그대로다. 그사이 lock이 바뀐
커밋은 있었다. 11월에 Next.js를 16.4.1에서 16.4.6으로 올린 보안 업그레이드 같은
것들이다. 하지만 lock 전체를 범위 안에서 다시 받은 적은 없었다.

정리 직전의 lock으로 `pnpm audit --json`을 다시 돌려 advisory 89개를 뽑았다.
각각의 고친 버전이 npm에 언제 배포됐는지 `npm view <패키지> time`으로 찾았다.

| 고친 버전의 배포일 | advisory 수 |
|---|---|
| 10월 글(10월 28일 작업) 이전 | **83** |
| 그 이후 | 6 (cross-spawn 3, glob 2, minimatch 1) |

예를 들어 flatted 3.4.0은 2026-03-08, minimatch 3.1.3은 2026-02-22에 나왔다.
**10월에 "부모가 올려 주기 전엔 못 한다"고 쓴 경고 대부분은, 고친 버전이 이미
나와 있었다.**

다만 "고친 버전이 나와 있었다"와 "10월에 `pnpm update`만으로 풀렸다"는 같은 말이
아니다. 부모 패키지의 버전 범위가 그 버전을 받아 줘야 하고, 이번에는 범위 밖인
eslint-config-next 메이저 업그레이드도 같이 했다. 10월에는 `pnpm update`를 돌려
보지 않았다. 그래서 그때 몇 건이 풀렸을지는 모른다. 확실한 것은 하나다.
**"손댈 수 없다"는 확인하지 않고 내린 판단이었다.**

### 위험도 판단은 그대로다

10월 글의 다른 결론, 곧 **이 블로그에서 실제 노출은 없다**는 판단은 이번에도
바뀌지 않았다.

- 위 패키지는 **빌드와 개발 때만 돈다.** 배포되는 것은 `out/`의 정적 HTML이다.
- 빌드 입력은 내가 직접 쓴 md 파일이다. 남이 보낸 입력을 받는 곳이 없다.

산출물을 뒤져 확인하는 과정은 10월 글에 있다. 이번 Critical인 cross-spawn은 그때
뒤져 본 목록에 없던 패키지라 원문을 따로 읽었다. advisory 원문에 따르면 문제는
Windows에서 `.bat`·`.cmd` 같은 배치 파일을 실행할 때 생긴다. 인자가 `cmd.exe`에서
한 번 더 파싱되면서, 조작된 인자가 따옴표를 벗어나 임의 명령을 실행할 수 있다.
원문은 **신뢰할 수 없는 입력을 Windows에서 인자로 넘기는 애플리케이션**을 위험
대상으로 든다. 이 블로그의 빌드에는 그런 입력이 없다. 이 저장소에 있던 버전은
7.0.6이었고, 정리 뒤 7.1.2가 됐다. 다만 개별 취약점을 이 저장소에서 재현해 보지는
않았다.

그런데도 이번엔 정리하기로 했다. 10월과 달라진 이유는 두 가지다.

- **비용이 생각보다 작았다.** 고친 버전이 이미 나와 있으니 `overrides`를 쌓을
  일이 거의 없다. 10월에 걱정한 "도구가 깨질 위험"은 범위 안 갱신에서는 작다.
- **87건 사이에서는 진짜 위험한 1건이 안 보인다.** 앞 절에서 봤듯 경고는 가만히
  있어도 늘어난다. 이번 Critical인 cross-spawn도 12월 1일에 새로 올라온 경고였다.
  바닥을 0으로 맞춰 둬야 새로 뜬 1건이 눈에 들어온다.

원인의 상당 부분이 **설정이 낡아서**였다는 점도 있다. `next`는 16인데 lint
설정은 15에 머물러 있었다.

## 3. `pnpm update` — 범위 안에서 먼저 올린다

첫 단계는 인자 없는 `pnpm update`다. pnpm 문서에 따르면 이 명령은
`package.json`에 적힌 범위를 지키면서 모든 의존성을 올린다. 메이저를 넘지 않으니
가장 안전한 단계다.

```bash
pnpm update
```

lock만 바뀌는 게 아니었다. `package.json`의 범위도 설치된 버전으로 다시 적혔다.
문서에도 새 버전을 선언 위치에 다시 쓰되 `^` 같은 연산자는 유지한다고 나온다.

| 패키지 | 전 | 후 |
|---|---|---|
| react | `^19.2.4` | `^19.3.1` |
| tailwindcss | `^3.4.1` | `^3.4.19` |
| markdown-it | `^15.0.0` | `^15.0.3` |
| postcss | `^8` | `^8.5.34` |

## 4. eslint-config-next 16으로 올리며 생긴 일

lint 패키지는 `devDependencies`로 옮기면서 `next`와 버전을 맞췄다.

```bash
pnpm remove eslint eslint-config-next @eslint/eslintrc
pnpm add -D eslint@^9 eslint-config-next@16.4.6
```

### FlatCompat 설정이 깨졌다

기존 `eslint.config.mjs`는 `FlatCompat`로 옛 형식 설정을 감싸는 방식이었다.
핵심은 `compat.config({ extends: ["next"] })` 한 줄이다. 16으로 올리자 eslint가
`@eslint/eslintrc`의 `ConfigValidator.validateConfigSchema`에서 스택트레이스를
뱉으며 멈췄다.

설치된 Next.js에 딸린 문서(`node_modules/next/dist/docs/`)를 열어 봤다. ESLint
설정 문서는 `eslint-config-next/core-web-vitals`를 import해서 배열에 펼쳐 넣는
형식을 보여 준다. 16 업그레이드 문서에는 이런 문장도 있었다.

```text
The `next lint` command has been removed. Use Biome or ESLint directly.
`next build` no longer runs linting.
```

Next.js 16 블로그도 `@next/eslint-plugin-next`가 기본으로 flat config 형식을
쓴다고 밝힌다. **`FlatCompat`로 감쌀 이유가 없어진 것이다.** 원래 쓰던
`extends: ["next"]`와 같은 기본 설정을 `eslint-config-next`에서 바로 가져오도록
바꿨다. `FlatCompat`와 `@eslint/eslintrc`는 지웠다.

```js
// eslint-config-next 16부터는 flat config를 직접 내보낸다. FlatCompat가 필요 없다.
import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

const eslintConfig = defineConfig([
  ...next,
  {
    rules: {
      "react/no-unescaped-entities": "off",
      "@next/next/no-page-custom-font": "off",
      // 정적 export라 "N일 전"·NEW·테마처럼 브라우저에서만 아는 값은 마운트 뒤
      // effect에서 setState로 넣는다. 첫 렌더를 서버 HTML과 맞추려는 의도된 패턴이다.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
```

`next lint`가 없어졌으니 `package.json`의 lint 스크립트도 `next lint`에서
`eslint .`로 바꿨다.

### `set-state-in-effect` 오류 6건

새 설정으로 돌리자 처음 보는 오류가 나왔다.

```text
12 problems (6 errors, 6 warnings)
```

오류 6건은 전부 같은 규칙이었다.

```text
Error: Calling setState synchronously within an effect can trigger cascading renders
  (react-hooks/set-state-in-effect)
```

위치는 `AdminDashboard`(2건), `ScrollToTopButton`, `Theme`, `CardDateArea`,
`Footer`였다.

React 문서에 따르면 이 규칙은 effect 안에서 동기로 `setState`를 부르는 코드를
잡는다. 렌더 → 커밋 → effect → 다시 렌더로 이어져 화면을 그리기 전에 패스가 한
번 더 생기기 때문이다. 문서는 props를 state로 복사하거나 파생값을 effect에서
계산하는 경우를 대표적인 위반으로 들고, 그런 값은 렌더 중에 계산하라고 권한다.
React Compiler 1.0 발표 글에 따르면 이런 컴파일러 기반 규칙이
`eslint-plugin-react-hooks`의 `recommended` 프리셋에 들어 있다.
eslint-config-next를 16으로 올린 뒤 이 규칙이 오류로 잡혔다.

6곳을 하나씩 열어 보니 이유가 한 가지가 아니었다.

| 위치 | effect에서 하는 일 | 이유 |
|---|---|---|
| `CardDateArea` | "N일 전"·NEW 계산 | 브라우저의 현재 시각이 필요하다 |
| `Theme` | `setMounted(true)` 뒤에야 그린다 | 테마는 브라우저에서만 안다. 첫 렌더를 서버 HTML과 맞춘다 |
| `ScrollToTopButton` | `IntersectionObserver`가 없으면 바로 보이게 한다 | 브라우저 기능 확인 |
| `Footer` | `setMounted(true)` 뒤에야 그린다 | 고정 문구와 링크뿐이다. 브라우저 전용 값이 없다 |
| `AdminDashboard` (2건) | 조회 전에 로딩·"조회 중" 상태로 바꾼다 | 데이터 요청의 로딩 상태. 관리자 전용 페이지 |

앞의 세 곳은 **브라우저에서만 알 수 있는 값**을 다룬다. `CardDateArea`가
가장 분명한 예다. 이 컴포넌트는 "N일 전"과 NEW 표시를 **브라우저의 현재 시각**으로
계산한다.

```text
렌더 중에 계산하면   빌드 때 그린 HTML에는 빌드 시각 기준 값이 들어가고
                     브라우저는 hydration 때 지금 시각으로 다시 계산한다
                     → 두 값이 달라 hydration 불일치가 난다
effect에서 계산하면  첫 렌더는 서버 HTML과 같다 → 불일치 없음
                     마운트 뒤 브라우저 시각으로 다시 그린다
```

규칙 문서가 권하는 "렌더 중에 계산"은 이 경우에 맞지 않는다. 규칙 문서 자체는
이런 경우를 허용 예로 다루지 않는다. 대신 react.dev의 `hydrateRoot` 문서가
"Handling different client and server content" 절에서 바로 이 상황을 다룬다.
effect에서 `setIsClient(true)`를 불러 클라이언트에서만 다른 내용을 그리는 방법을
보여 준다. 이 블로그가 쓰는 방식이 그것이다.

나머지 세 곳은 성격이 다르다. `Footer`는 테마와 같은 `mounted` 패턴을 쓰지만 그리는
것이 고정 문구와 링크뿐이라, 마운트를 기다릴 이유가 없다. 패턴을 복사해 온 흔적으로
보인다. `AdminDashboard`의 2건은 요청을 보내기 전에 로딩 상태로 바꾸는 흔한 데이터
요청 코드다. 규칙 문서도 effect 안에서 로딩 상태를 동기로 바꾸는 코드를 위반 예로
든다. 셋 다 규칙의 취지대로라면 고칠 수 있는 쪽이다. 이번 작업은 의존성
정리가 목적이라 손대지 않았다.

그래서 규칙을 끄고 이유를 설정 파일에 주석으로 남겼다. 결과는 이렇다.

```text
6 problems (0 errors, 6 warnings)
```

남은 경고 6건은 원래 있던 `<img>` 관련 경고 등이다. **규칙을 프로젝트 전체에서
끈 것은 대가가 있다.** `Footer`·`AdminDashboard`처럼 고칠 수 있는 곳도, 앞으로 새로 생길
effect 안 `setState`도 잡히지 않는다. 컴포넌트 단위로 끌지, 전체로 끌지는 다시 볼
거리로 남겨 둔다.

## 5. 범위 안에서 안 풀리는 2건 — overrides

여기까지 하고 나니 audit에 `2 moderate`가 남았다. 둘 다 직접 의존성이 버전을
묶고 있어서 `pnpm update`로는 안 풀리는 경우였다.

| 패키지 | 고쳐진 버전 | 왜 안 올라가나 |
|---|---|---|
| postcss-selector-parser | `>=6.1.5` | `@tailwindcss/typography`가 `6.0.10`으로 정확히 고정 |
| yaml | `>=2.8.3` | tailwindcss의 `postcss-load-config`가 peer로 끌어온 2.8.0이 lock에 남음 |

이럴 때 쓰는 게 pnpm의 overrides다. 의존성 그래프 안의 특정 패키지 버전을 강제로
바꾼다.

### 경고 메시지를 잘못 읽었다

처음에는 `package.json`에 `"pnpm": { "overrides": { ... } }`를 넣고
`pnpm install`을 돌렸다. 그러자 이런 경고가 떴다. 커밋 전에 되돌린 시도라 저장소
기록에는 남아 있지 않다.

```text
[WARN] The "pnpm" field in package.json is no longer read by pnpm.
The following keys were ignored: "pnpm.overrides".
See https://pnpm.io/settings for the new home of each setting.
```

이 저장소는 `packageManager`로 pnpm 10.28.2를 쓴다. 그래서 나는 "pnpm 10.28이
`package.json`의 overrides를 안 읽는다"고 판단하고 설정을 옮겼다. 그런데 그
순간 audit은 이미 `No known vulnerabilities found`를 내고 있었다. 무시됐다는
설정이 효과를 낸 것이다. 이 모순을 그때는 그냥 넘겼다.

나중에 다시 확인해 보니 **경고를 찍은 것은 pnpm 10이 아니었다.**

```text
cd ~ && pnpm -v        →  11.15.1   (전역에 깔린 pnpm)
저장소 안에서 pnpm -v  →  경고를 먼저 찍고 10.28.2 출력
```

전역에 깔린 pnpm 11.15.1이 먼저 `package.json`을 읽어 경고를 내고, 그다음
`packageManager`에 적힌 10.28.2에게 설치를 넘긴 것이다. pnpm 문서에도
`package.json`의 `pnpm` 필드를 읽지 않는 것은 **v11부터**라고 적혀 있다.

확인하려고 scratchpad에 시험 프로젝트를 따로 만들었다. pnpm 10.28.2로 고정하고
`package.json`의 `pnpm.overrides`로 `postcss-selector-parser@6`을 `^6.1.5`로
올렸다. 같은 경고가 나왔지만 lock에는 overrides가 기록됐고 6.1.6이 설치됐다.
**10.28.2는 `package.json` overrides를 적용하고 있었다.** 처음의 audit 0건은
진짜였다.

경고가 어느 pnpm에서 나왔는지 확인하지 않고 판단한 실수였다. 다만 결론은 크게
틀리지 않았다. pnpm 10 문서도 overrides를 `pnpm-workspace.yaml`에 두는 설정으로
안내하고, 11부터는 그쪽만 읽는다. 어차피 옮겨야 할 자리였다.

```yaml
# 단일 패키지 저장소다. pnpm 11부터 package.json의 "pnpm" 필드를 읽지 않으므로
# overrides를 여기 둔다. 이 저장소가 쓰는 pnpm 10도 이 파일을 읽는다.

# 하위 의존성의 알려진 취약점을 같은 메이저 안에서 막는다.
# - @tailwindcss/typography가 postcss-selector-parser를 6.0.10으로 고정해 둔다
# - yaml은 tailwindcss의 postcss-load-config가 peer로 끌어온다
overrides:
  postcss-selector-parser@6: ^6.1.5
  yaml@2: ^2.8.3
```

키를 `패키지@범위`로 쓴 데는 이유가 있다. pnpm 10 문서는 키에 범위를 붙인
`"bar@^2.1.0"` 같은 형식을 예로 든다. 범위를 붙여 **6.x와 2.x에만** 걸리게 하려는
의도다. 나중에 다른 메이저가 그래프에 들어와도 억지로 끌어내리지 않게 하려는
것이다. 값도 같은 메이저 안의 범위로 뒀다.

`pnpm install` 뒤 lock 맨 위에 overrides가 기록됐고, postcss-selector-parser는
6.1.6 하나로 통일됐다.

```text
No known vulnerabilities found
```

| 단계 | `pnpm audit` |
|---|---|
| 시작 | 92건 (low 8, moderate 39, high 44, critical 1) |
| `pnpm update` + lint 패키지 정리 뒤 | 2건 (moderate) |
| overrides 뒤 | **0건** |

## 6. 결과물이 같은지 확인한다

의존성만 올렸으니 블로그 화면은 그대로여야 한다. 그걸 확인하는 게 가장 오래
걸렸다.

기본 검사부터 돌렸다. `pnpm test` 223개 통과, `tsc --noEmit` 통과, `pnpm lint`
오류 0. 하지만 이건 코드가 돈다는 것까지만 알려 준다. **나가는 HTML이 같은지는
따로 봐야 한다.**

업데이트 전에 `pnpm build`로 만든 `out/`을 복사해 두고, 업데이트 뒤의 `out/`과
비교했다. 처음엔 `diff -rq`를 썼다.

```text
diff -rq  →  666개 파일이 다름
```

쓸모없는 결과였다. 빌드 ID와 청크 해시가 바뀌면 파일 이름과 참조가 전부 바뀐다.
**전부 다르다는 건 아무것도 알려 주지 않는다.**

그래서 cheerio로 HTML 107개를 직접 열어 의미 있는 부분만 비교했다.

- 파일 목록
- 페이지별 `<head>`의 title, meta, canonical, alternate, JSON-LD
- `<main>`
- body 텍스트

처음 돌렸을 때는 108건이 달랐다. 들여다보니 body 텍스트에 inline `<script>`, 곧
RSC payload가 섞여 있었다. 비교하려는 것은 화면에 보이는 본문이다. script를 빼고
다시 비교하자 1건이 남았다.

```text
script 포함   108건 차이
script 제외     1건 차이
  └ en/claude-code-token-optimization.html
    <head> 안 <meta name="next-size-adjust">의 위치만 다름
    (전후 모두 107개 페이지 전부에 이 태그가 있음)
```

태그가 사라지거나 새로 생긴 게 아니라 위치만 다르다.
`sitemap.xml`, `robots.txt`, `feed.xml`, `en/feed.xml`은 바이트 단위로 같았다.

## 7. 푸시 전에 새 버전을 조회한다

로컬 audit은 0건인데 Security 탭에는 경고가 그대로였다. 아직 푸시하지 않았으니
당연하다. 그렇다고 푸시하고 기다려 보는 건 순서가 거꾸로라고 생각했다. 새로
설치된 버전에 다른 advisory가 걸려 있을 수도 있기 때문이다.

GitHub의 공개 Advisory API로 버전별로 직접 조회했다.

```text
https://api.github.com/advisories?ecosystem=npm&affects=<패키지>@<버전>
```

문서에 따르면 `affects`에는 `패키지` 또는 `패키지@버전`을 넣는다. 토큰 없이
호출해도 응답이 왔다. 다만 비인증 요청은 IP당 시간당 60회로 묶인다.

먼저 **조회가 실제로 취약 버전을 잡는지** 확인했다. 푸시 전 lock에 있던 예전
버전 세 개를 대조군으로 넣었다.

| 대조군 (예전 버전) | 조회 결과 |
|---|---|
| cross-spawn 7.0.6 | 3건 (Critical 1, High 2) |
| flatted 3.3.3 | 2건 |
| js-yaml 3.15.1 | 1건 |

잡는다. 그다음 새 버전을 조회했다.

| 패키지 | 푸시 전 lock | 업데이트 뒤 | 새 버전 조회 결과 |
|---|---|---|---|
| cross-spawn | 7.0.6 | 7.1.2 | 0건 |
| flatted | 3.3.3 | 3.6.1 | 0건 |
| undici | 7.22.0 | 7.30.5 | 0건 |
| brace-expansion | 1.1.12, 2.0.2, 5.0.12 | 1.1.22, 5.1.2 | 0건 |
| minimatch | 3.1.2, 9.0.5, 10.2.6 | 3.1.5, 11.0.10 | 0건 |
| postcss | 8.5.6, 8.5.23 | 8.5.23, 8.5.34 | 0건 |
| markdown-it | 15.0.0 | 15.0.3 | 0건 |
| js-yaml | 3.15.1, 4.1.0 | 3.15.3, 4.3.3 | 0건 |

대조군이 걸리고 새 버전이 0건이면, 적어도 "조회가 원래 아무것도 못 잡는다"는
가능성은 지울 수 있다.

그리고 푸시했다. 뒤에 Dependabot 경고를 GitHub API로 다시 조회했다.

```text
gh api "repos/<owner>/<repo>/dependabot/alerts?state=open"   →  0건
전체 경고 270건                                             →  모두 fixed
그중 87건의 fixed_at                                        →  2026-12-07 06:40:35Z ~ 06:40:43Z
```

저장소 activity API로 본 푸시 시각은 06:40:28Z다. **푸시하고 7~15초 만에 열린
경고 87건이 전부 닫혔다.** 읽어 본 GitHub 문서에서 "취약 버전이 lock에서 사라지면
경고가 자동으로 닫힌다"는 문장은 찾지 못했다. 하지만 이 저장소에서는 그렇게
동작했다.

## 정리

| 항목 | 전 | 후 |
|---|---|---|
| Dependabot 열린 경고 | 87건 | 0건 |
| `pnpm audit` | 92건 | 0건 |
| eslint-config-next | 15.1.6 (`dependencies`) | 16.4.6 (`devDependencies`) |
| ESLint 설정 | FlatCompat + `extends: ["next"]` | flat config 직접 import |
| lint 스크립트 | `next lint` | `eslint .` |
| overrides | 없음 | `pnpm-workspace.yaml`에 2건 |
| 빌드 결과물 | — | head·main·본문 차이 0 (태그 순서 1건 제외) |

돌아보면 의존성을 올리는 일 자체는 짧았다. 시간은 세 질문에 들었다.

- **"손댈 수 없다"는 확인한 말이었나.** 10월에는 부모가 올려 줘야 한다고 했다.
  그런데 advisory 89개 중 83개는 고친 버전이 이미 나와 있었다. `pnpm update` 한
  번을 돌려 봤으면 판단이 달랐을 수 있다.
- **이 경고가 정말 그 도구에서 나왔나.** pnpm 경고를 pnpm 10이 낸 줄 알았지만
  전역의 pnpm 11이었다. 메시지를 믿기 전에 `pnpm -v`부터 봤어야 했다. audit이
  0건이라는, 판단과 맞지 않는 신호도 이미 눈앞에 있었다.
- **결과물이 정말 같은가.** `diff -rq`의 666개는 "다르다"는 말만 할 뿐 무엇이
  다른지 말해 주지 않는다. 비교할 단위를 head, main, 본문으로 좁혀야 의미 있는
  1건이 남는다.

10월 글의 "Dependabot의 숫자는 읽어야 할 신호지 지워야 할 목록이 아니다"는 지금도
맞다고 본다. 고친 것은 그 뒤에 붙인 판단이다. 정적 사이트라면 경고 대부분은 빌드
도구 안에 머문다. 그래도 바닥이 87건이면 다음에 올 진짜 1건을 놓친다. 그리고
치우는 비용은 생각보다 작았다.

그래서 기준을 이렇게 바꿨다. 먼저 **범위 안 갱신으로 얼마나 풀리는지 돌려 본다.**
위험이 낮은 경고라도 그 정도로 풀린다면 치워 둔다. 치운 뒤에는 나가는 결과물이
같은지를 숫자로 확인한다.

## 참고

- [Dependabot 경고 84개, 실제로 위험한 건 몇 개일까](/dependabot-alerts) — 한 달 전의 앞 글. 산출물에 취약 코드가 남는지 확인한 과정
- [About Dependabot alerts](https://docs.github.com/en/code-security/dependabot/dependabot-alerts/about-dependabot-alerts) — 경고가 만들어지는 시점, 검토된 advisory만 경고를 만든다는 설명
- [Troubleshooting the detection of vulnerable dependencies](https://docs.github.com/en/code-security/dependabot/troubleshooting-dependabot/troubleshooting-the-detection-of-vulnerable-dependencies) — Dependabot이 주기가 아니라 변경 시점에 스캔한다는 설명
- [Dependency graph supported package ecosystems](https://docs.github.com/en/code-security/supply-chain-security/understanding-your-software-supply-chain/dependency-graph-supported-package-ecosystems) — `pnpm-lock.yaml` 지원과 transitive 탐지
- [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) — cross-spawn Windows 배치 파일 명령 주입. 고정 버전 7.1.0, 6.0.7
- [pnpm update](https://pnpm.io/cli/update) — 범위 안에서 올리고 `package.json`에 다시 쓰는 동작
- [pnpm audit](https://pnpm.io/cli/audit) — audit 명령 설명
- [pnpm Migrating from v10](https://pnpm.io/migration) — v11부터 `package.json`의 `pnpm` 필드를 읽지 않는다는 안내
- [pnpm package.json](https://pnpm.io/package_json) — `pnpm` 필드 대신 `pnpm-workspace.yaml`을 쓰라는 설명
- [pnpm 10.x Settings](https://pnpm.io/10.x/settings) — `overrides`의 위치와 `패키지@범위` 문법
- [pnpm Settings](https://pnpm.io/settings) — 현행 설정 위치
- [pnpm 11 release discussion](https://github.com/orgs/pnpm/discussions/11377) — pnpm 11 릴리스
- [Next.js 16](https://nextjs.org/blog/next-16) — `next lint` 제거, `@next/eslint-plugin-next`의 flat config 기본값
- [set-state-in-effect](https://react.dev/reference/eslint-plugin-react-hooks/lints/set-state-in-effect) — 규칙의 취지, 위반 예(로딩 상태를 동기로 바꾸기 포함), 허용 예
- [hydrateRoot: Handling different client and server content](https://react.dev/reference/react-dom/client/hydrateRoot#handling-different-client-and-server-content) — effect에서 `setIsClient(true)`로 클라이언트 전용 내용을 그리는 방법
- [React Compiler v1.0](https://react.dev/blog/2025/10/07/react-compiler-1) — 컴파일러 기반 린트 규칙이 `recommended` 프리셋에 들어간다는 발표
- [List global security advisories (GitHub REST API)](https://docs.github.com/en/rest/security-advisories/global-advisories?apiVersion=2022-11-28#list-global-security-advisories) — `affects` 파라미터 형식
- [Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) — 비인증 요청 시간당 60회
