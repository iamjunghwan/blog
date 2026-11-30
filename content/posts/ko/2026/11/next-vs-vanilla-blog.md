---
slug: next-vs-vanilla-blog
title: "지금 운영하고 있는 블로그를 AI를 활용해 프레임워크 없이 재구현해서 비교해보기"
date: 2026-11-30
tags: ["nextjs", "javascript", "typescript"]
draft: true
---

# 지금 운영하고 있는 블로그를 AI를 활용해 프레임워크 없이 재구현해서 비교해보기

---

처음에 Next.js를 이용해서 블로그를 만들어서 운영하려고 한 이유는 여러 가지가 있다.

메타 프레임워크를 이용해서 새로 나온 기능을 점진적으로 적용해 보는 것, 데이터를 DB 대신 md로 관리해 보기, 검색 엔진 노출(SEO) 등이다.
나 혼자만의 무언가를 만들고 운영해 보며 실무에서 추구하는 방향성과 다른 부분을 경험해 보고 싶었다.

사소하지만 많은 부분을 공부하면서 배웠고, 분석, 기획, 개발까지 모든 부분을 도맡아 해 본 경험도 좋았다.

무언가를 하나 만들다 보면 가지치기로 궁금한 점이 계속 생기게 된다.
그중 하나가 AI를 사용하다 보니 프레임워크가 정말 필요할까 하는 궁금증이었다. 시간이 난 김에 직접 비교해 보기로 했다.

블로그를 Next.js와 React 없이 다시 만들고, 두 결과물을 숫자로 비교해 봤다.

## 1. 규칙

비교가 공정하려면 조건이 같아야 한다. 규칙은 이렇게 정했다.

- **글은 같은 것을 쓴다.** 원본 저장소의 `content/`를 그대로 복사해서 빌드한다.
- **범위도 같다.** ko/en 홈, 글, 태그 목록과 페이지네이션, about, 404, 검색,
  다크모드, 캐러셀, 메뉴, 언어 전환, sitemap·robots·SEO 메타·JSON-LD,
  폰트 서브셋까지 전부 만든다.
- **프레임워크는 쓰지 않는다.** Next, React, 템플릿 엔진, 번들러, 개발 서버
  도구는 쓰지 않는다. TS와 JSX를 실행하는 데는 `tsx`(내부는 esbuild)를 쓰지만
  번들은 하지 않는다. 파일 하나씩 변환만 한다.
- **부품 라이브러리는 그대로 쓴다.** `markdown-it`, `prismjs`, `gray-matter`,
  `cheerio`, `tailwindcss` CLI는 원본도 쓰고 있었다. 이것까지 다시 만들면 비교
  대상이 "프레임워크"가 아니게 된다.

## 2. 무엇을 직접 만들어야 했나

Next.js가 알아서 해 주던 일을 하나씩 걷어 내니, 직접 채워야 할 빈칸은
다섯 개였다.

| Next가 해 주던 일       | 바닐라에서 대신한 것                                 |
| ----------------------- | ---------------------------------------------------- |
| React 서버 렌더링       | JSX를 HTML 문자열로 바꾸는 작은 런타임               |
| `generateStaticParams`  | URL → 페이지 함수 목록 (라우트 표)                   |
| `generateMetadata`      | metadata 객체 → `<head>` 태그                        |
| `"use client"` 컴포넌트 | 바닐라 TS 모듈 (검색, 테마, 메뉴, 캐러셀, 태그 목록) |
| `next dev`              | 파일 감시 + 정적 서버 + 자동 새로고침                |

### JSX는 그대로 쓴다

컴포넌트를 전부 템플릿 문자열로 다시 쓰고 싶지는 않았다. JSX는 문법일 뿐이고,
React는 그 문법을 처리하는 런타임 중 하나다. TypeScript의 `jsxImportSource`를
바꾸면 React 대신 내가 만든 함수가 불린다.

```json
// tsconfig.json
"jsx": "react-jsx",
"jsxImportSource": "#jsx"
```

이러면 컴파일러가 JSX를 `#jsx/jsx-runtime`의 `jsx()` 호출로 바꾼다. 그 경로를
실제 파일에 잇는 건 Node의 subpath imports다.

```json
// package.json
"imports": {
  "#jsx/jsx-runtime": "./src/jsx/jsx-runtime.ts"
}
```

이 런타임은 훅도, 상태도, 컨텍스트도 없다. **이번 프로젝트는 SSG이므로 빌드 시점에 HTML로 직렬화한다.**
하는 일은 태그와 속성을 이어 붙이고 텍스트를 이스케이프하는 것뿐이다.

```ts
function renderChild(child: Child): string {
  if (
    child === null ||
    child === undefined ||
    child === false ||
    child === true
  ) {
    return "";
  }
  if (Array.isArray(child)) {
    return child.map(renderChild).join("");
  }
  if (child instanceof SafeHtml) {
    return child.value;
  }
  return escapeHtml(String(child));
}
```

손이 가는 곳은 속성 이름이다. React 프롭 이름을 HTML 속성 이름으로 바꾸는 표를
따로 둔다. `className` → `class`, `htmlFor` → `for`, `strokeLinecap` →
`stroke-linecap` 같은 것이다. 표에 없는 이름은 그대로 출력된다. 지금 표는 이
블로그가 쓰는 이름만 담고 있어서, `httpEquiv`나 `colSpan`을 쓰게 되면 그때
채워야 한다. 이스케이프 규칙은 React와 똑같이 맞췄다. 그래야
결과물을 비교할 때 엉뚱한 차이가 생기지 않는다.

### 동작이 필요한 곳만 JS를 붙인다

검색 모달이나 다크모드 토글처럼 클릭에 반응해야 하는 곳은 HTML에
`data-island` 속성을 달아 두고, `src/client/`의 모듈이 그 요소를 찾아 이벤트를
붙인다. Next는 React 런타임을 받아 Client Component를 hydration한다. 바닐라는
런타임 없이 **필요한 조각에만** 이벤트를 붙인다.

### 개발 서버도 직접

`next dev`가 없으니 개발 서버도 만들어야 했다. Node 내장 `http`, `fs`,
`child_process`만 썼다.

```text
파일 저장 → fs.watch 감지 → 100ms 모아서 → 자식 프로세스로 빌드 → dist/ 갱신
                                                          ↓
브라우저 ← SSE로 "reload"나 "error" 전송 ← 빌드가 끝남
```

빌드를 같은 프로세스에서 다시 `import`하면 Node 모듈 캐시 때문에 고친 코드가
반영되지 않는다. 그래서 **빌드는 매번 새 자식 프로세스로 돌린다.** 바뀐 파일이
CSS면 CSS만, 클라이언트 모듈이면 JS만 다시 만든다.

이 부분이 제일 까다로웠다. 깨진 링크 검사의 오탐, CSS 변경이 HTML 빌드로
잘못 분류되던 문제, 빌드가 실패한 뒤 `dist`가 반쯤만 남는 문제, 정적 서버의
경로 탈출(`../`)까지 리뷰에서 하나씩 잡아 고쳤다.

## 3. AI와 만든 방식

코드는 Claude Code가 썼다. 내가 한 일은 범위를 정하고, 계획을 승인하고, 결과를
확인하는 것이었다. 흐름은 Superpowers 플러그인의 순서를 그대로 따랐다.

```text
설계 문서 → 구현 계획(태스크 14개) → 태스크마다 서브에이전트가 구현 → 리뷰 → 커밋
```

- **설계**: 무엇을 만들고 무엇으로 비교할지 먼저 문서로 정했다. 1절의 규칙과
  "URL·메타·JSON-LD·본문이 같아야 한다"는 비교 기준이 여기서 나왔다.
- **계획**: 설계를 태스크 14개로 나눴다. 태스크마다 만들 파일, 먼저 쓸 테스트,
  확인 명령, 커밋 메시지까지 적었다.
- **구현**: 태스크 하나를 새 서브에이전트 하나가 맡았다. 앞 태스크의 대화는 모르고
  계획서만 읽고 만든다. 끝나면 리뷰를 거치고, 내 승인을 받아 태스크마다 커밋했다.

### 리뷰가 잡은 것

테스트는 통과했지만 리뷰에서 걸린 버그가 있었다.

| 어디서                | 잡은 문제                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------ |
| 공용 컴포넌트         | JSON-LD 안의 `<`를 이스케이프하지 않았다                                                   |
| 빌드                  | 부분 빌드 옵션 이름이 겹쳐 늘 실패했다. 코드 예시 속 경로를 깨진 링크로 셌다               |
| 개발 서버             | CSS 변경을 HTML 빌드로 분류했다. 스트림 오류로 죽었다. 정적 서버에서 `../`로 경로를 벗어날 수 있었다 |
| 마지막 전체 리뷰      | Lighthouse 측정이 서버를 막아 전부 시간 초과가 났다. `src/lib` 변경 때 JS를 다시 만들지 않았다 |

### 계획이 틀린 곳도 있었다

계획은 11월 20일에 썼다. 구현을 시작하기 전에 원본 블로그의 `app/lib/posts`를
단계별 폴더로 정리하면서, 계획 속 파일 경로가 틀리게 됐다. 지휘하는 메인 세션이
옛 경로와 새 경로의 대응표를 만들어 태스크마다 서브에이전트에게 알려 줬다.

### AI가 하지 못한 것

브라우저에서 직접 눌러 보는 확인은 하지 못했다. 작업 환경에 브라우저 자동화
도구가 없었다. 검색 모달, 테마, 메뉴, 캐러셀, 개발 서버의 자동 새로고침과 에러
오버레이는 코드와 테스트로만 확인했다. 리뷰에서 나온 작은 결함(글이 0개일 때
캐러셀이 "1 / 0"을 보이는 것 등)은 고치지 않고 기록만 남겼다.

## 4. 결과물은 같은가

숫자를 비교하기 전에 먼저 확인할 게 있다. **두 쪽이 같은 사이트를 만드는가.**
다르면 숫자를 비교할 의미가 없다.

두 빌드 결과를 URL별로 맞대어 보는 스크립트를 만들었다.

| 항목                       | 결과         |
| -------------------------- | ------------ |
| URL (Next / 바닐라 / 공통) | 98 / 98 / 98 |
| 한쪽에만 있는 URL          | 0            |
| 메타 태그 차이             | 0            |
| JSON-LD 차이               | 0            |
| 본문(`<main>`) 차이        | 0            |
| sitemap.xml · robots.txt   | 동일         |

비교 스크립트가 차이를 정말 잡는지도 확인했다. `<main>`과 `<title>`을 일부러
바꿔 넣었더니 둘 다 잡아냈다.

다만 이 비교는 `<main>`, 메타, JSON-LD까지만 본다. header, footer, 언어 전환
링크처럼 `<main>` 밖에 있는 마크업과 클릭했을 때의 동작은 자동 비교 범위
밖이다.

## 5. 숫자

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">Next와 바닐라 (모두 작을수록 좋다)</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">바닐라</span></div>
<div class="post-chart-grid">
<div><div class="post-chart-panel-title">빌드 시간 (콜드, 5회 중앙값)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:28.49%"></span></span><span class="post-chart-values"><span>17.2s</span><span class="is-vanilla">4.9s</span></span></div></div>
<div><div class="post-chart-panel-title">설치된 패키지 수</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:31.22%"></span></span><span class="post-chart-values"><span>426</span><span class="is-vanilla">133</span></span></div></div>
<div><div class="post-chart-panel-title">node_modules 크기</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:8.84%"></span></span><span class="post-chart-values"><span>708.4 MB</span><span class="is-vanilla">62.6 MB</span></span></div></div>
<div><div class="post-chart-panel-title">출력 전체 크기</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:39.8%"></span></span><span class="post-chart-values"><span>19.6 MB</span><span class="is-vanilla">7.8 MB</span></span></div></div>
<div><div class="post-chart-panel-title">홈 JS (gzip)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:7.14%"></span></span><span class="post-chart-values"><span>185.0 KB</span><span class="is-vanilla">13.2 KB</span></span></div></div>
<div><div class="post-chart-panel-title">글 JS (gzip)</div><div class="post-chart-row no-label"><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:4.59%"></span></span><span class="post-chart-values"><span>182.9 KB</span><span class="is-vanilla">8.4 KB</span></span></div></div>
</div>
<p class="post-chart-note">지표마다 단위가 달라 차트를 나눴다. 각 차트는 Next 값을 끝으로 잡는다.</p>
</figure>

<details class="post-chart post-chart-table">
<summary>표로 보기</summary>

| 항목                         | Next     | 바닐라      |
| ---------------------------- | -------- | ----------- |
| 빌드 시간 (콜드, 5회 중앙값) | 17.2s    | **4.9s**    |
| 설치된 패키지 수             | 426      | **133**     |
| `node_modules/.pnpm` 크기    | 708.4 MB | **62.6 MB** |
| 출력 전체 크기               | 19.6 MB  | **7.8 MB**  |
| 홈 JS (gzip)                 | 185.0 KB | **13.2 KB** |
| 글 JS (gzip)                 | 182.9 KB | **8.4 KB**  |

</details>

### 빌드 시간

빌드는 약 3.5배 빨라졌다. Next 쪽은 첫 측정에서 16.4~35.1초로 크게 흔들렸다.
원인은 가리지 못했고, 다시 쟀을 때 17.0~18.2초로 안정돼서 그 값을 적었다.

### 출력 크기

출력 크기 차이의 대부분은 `.txt` 파일이다. Next는 페이지마다 클라이언트
라우팅용 RSC 페이로드를 같이 만든다. 이게 **8.5 MB**였다. 바닐라는 클라이언트
라우팅을 하지 않으니 만들 필요가 없다.

### 페이지당 JS

가장 큰 차이는 여기다. 글 하나를 읽으러 들어온 사람이 받는 JS가 gzip 기준
**182.9 KB에서 8.4 KB**로, 약 22분의 1이 됐다. React 런타임과 hydration 코드가 빠지고,
검색·테마·메뉴 같은 작은 모듈만 남았기 때문이다.

### Lighthouse

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">Lighthouse 점수 (축은 70~100)</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">바닐라</span></div>
<div class="post-chart-grid">
<div><div class="post-chart-panel-title">성능</div><div class="post-chart-row"><span class="post-chart-label">홈</span><span class="post-chart-track"><span class="post-chart-dot" style="left:16.67%"></span><span class="post-chart-dot is-vanilla" style="left:33.33%"></span></span><span class="post-chart-values"><span>75</span><span class="is-vanilla">80</span></span></div><div class="post-chart-row"><span class="post-chart-label">글</span><span class="post-chart-track"><span class="post-chart-dot" style="left:76.67%"></span><span class="post-chart-dot is-vanilla" style="left:73.33%"></span></span><span class="post-chart-values"><span>93</span><span class="is-vanilla">92</span></span></div><div class="post-chart-row"><span class="post-chart-label">목록</span><span class="post-chart-track"><span class="post-chart-dot" style="left:20%"></span><span class="post-chart-dot is-vanilla" style="left:40%"></span></span><span class="post-chart-values"><span>76</span><span class="is-vanilla">82</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">접근성</div><div class="post-chart-row"><span class="post-chart-label">홈</span><span class="post-chart-track"><span class="post-chart-dot" style="left:73.33%"></span><span class="post-chart-dot is-vanilla" style="left:70%"></span></span><span class="post-chart-values"><span>92</span><span class="is-vanilla">91</span></span></div><div class="post-chart-row"><span class="post-chart-label">글</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:86.67%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">96</span></span></div><div class="post-chart-row"><span class="post-chart-label">목록</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:83.33%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">95</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">권장사항</div><div class="post-chart-row"><span class="post-chart-label">홈</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">글</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">목록</span><span class="post-chart-track"><span class="post-chart-dot" style="left:86.67%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>96</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
<div><div class="post-chart-panel-title">SEO</div><div class="post-chart-row"><span class="post-chart-label">홈</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">글</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span class="post-chart-label">목록</span><span class="post-chart-track"><span class="post-chart-dot" style="left:100%"></span><span class="post-chart-dot is-vanilla" style="left:100%"></span></span><span class="post-chart-values"><span>100</span><span class="is-vanilla">100</span></span></div><div class="post-chart-row"><span></span><span class="post-chart-axis"><span style="left:0%">70</span><span style="left:50%">85</span><span style="left:100%">100</span></span><span></span></div></div>
</div>
</figure>

<details class="post-chart post-chart-table">
<summary>표로 보기</summary>

| 페이지 | Next               | 바닐라              |
| ------ | ------------------ | ------------------- |
| 홈     | 75 / 92 / 96 / 100 | 80 / 91 / 100 / 100 |
| 글     | 93 / 96 / 96 / 100 | 92 / 96 / 100 / 100 |
| 목록   | 76 / 96 / 96 / 100 | 82 / 95 / 100 / 100 |

</details>

(성능 / 접근성 / 권장사항 / SEO, 로컬 서버 + 헤드리스 Chrome, 1회 측정)

JS가 크게 줄었으니 성능 점수가 크게 오를 거라 기대했는데, 차이가 생각만큼
크지 않았다. 글 페이지는 오히려 1점 낮다. 1회 측정이라 성능 점수는 회차마다
흔들린다. 그래서 이 결과로는 큰 결론을 내리지 않는다. 권장사항이 96에서 100으로
오른 것 정도만 눈여겨볼 만하다.

## 6. 코드는 줄었을까

이게 의외였다. **코드 줄 수는 거의 같다.**

<figure class="post-chart not-prose">
<figcaption class="post-chart-title">영역별 코드 줄 수</figcaption>
<div class="post-chart-legend"><span>Next</span><span class="is-vanilla">바닐라</span></div>
<div class="post-chart-row"><span class="post-chart-label">글 파이프라인·공용 로직</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:62.7%"></span><span class="post-chart-bar is-vanilla" style="width:63.61%"></span></span><span class="post-chart-values"><span>1239</span><span class="is-vanilla">1257</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">컴포넌트</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:100%"></span><span class="post-chart-bar is-vanilla" style="width:61.69%"></span></span><span class="post-chart-values"><span>1976</span><span class="is-vanilla">1219</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">라우트·페이지·메타데이터</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:26.32%"></span><span class="post-chart-bar is-vanilla" style="width:27.48%"></span></span><span class="post-chart-values"><span>520</span><span class="is-vanilla">543</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">클라이언트 동작</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:0%"></span><span class="post-chart-bar is-vanilla" style="width:17%"></span></span><span class="post-chart-values"><span>0</span><span class="is-vanilla">336</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">프레임워크 대체</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:0%"></span><span class="post-chart-bar is-vanilla" style="width:24.7%"></span></span><span class="post-chart-values"><span>0</span><span class="is-vanilla">488</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">스타일·설정</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:39.07%"></span><span class="post-chart-bar is-vanilla" style="width:38.71%"></span></span><span class="post-chart-values"><span>772</span><span class="is-vanilla">765</span></span></div>
<div class="post-chart-row"><span class="post-chart-label">스크립트</span><span class="post-chart-bars"><span class="post-chart-bar" style="width:7.03%"></span><span class="post-chart-bar is-vanilla" style="width:13.06%"></span></span><span class="post-chart-values"><span>139</span><span class="is-vanilla">258</span></span></div>
<p class="post-chart-note">합계: Next 4646줄, 바닐라 4866줄</p>
</figure>

<details class="post-chart post-chart-table">
<summary>표로 보기</summary>

| 영역                           | Next     | 바닐라   |
| ------------------------------ | -------- | -------- |
| 글 파이프라인·공용 로직        | 1239     | 1257     |
| 컴포넌트                       | 1976     | 1219     |
| 라우트·페이지·메타데이터       | 520      | 543      |
| 클라이언트 동작                | 0        | 336      |
| 프레임워크 대체 (직접 만든 것) | 0        | 488      |
| 스타일·설정                    | 772      | 765      |
| 스크립트                       | 139      | 258      |
| **합계**                       | **4646** | **4866** |

</details>

(빈 줄과 테스트는 빼고 셌다. Next 쪽은 바닐라에서 만들지 않은 admin, analytics,
썸네일 생성을 뺐다.)

컴포넌트는 약 750줄 줄었다. `useState`, `useEffect`, `"use client"` 경계를 위한
코드가 사라졌기 때문이다. 하지만 그만큼 다른 곳에서 늘었다. JSX 런타임, 빌드,
개발 서버 같은 **프레임워크 대체 코드가 488줄**, 컴포넌트 안에 있던 동작을
떼어 낸 **클라이언트 모듈이 336줄**이다.

프레임워크가 없어진다고 일이 없어지지는 않는다. **프레임워크가 하던 일이 내
코드로 옮겨 올 뿐이다.** 다만 그 코드는 내가 다 읽을 수 있고, 이 블로그에
필요한 만큼만 있다.

## 7. 잃은 것

공짜는 아니다.

- **클라이언트 라우팅이 없다.** 링크를 누르면 페이지 전체를 새로 불러온다.
  Next의 `<Link>` 프리페치도 없다.
- **정적 파일에 해시가 없다.** `/styles.css`, `/js/*`는 재방문 때 다시 확인을
  거친다. Next의 `/_next/static`은 해시 파일이라 영구 캐시가 된다.
- **개발 도구가 빈약하다.** HMR이 없고 저장하면 페이지 전체가 새로고침된다.
  에러 오버레이도 빌드 에러만 보여 주고, 타입 에러는 터미널에서만 볼 수 있다.
- **JSX 런타임은 계속 손봐야 한다.** 처음 보는 속성 이름이 나오면 표에 추가해야
  한다.

## 정리

- 같은 글로 만든 98개 URL에서 본문, 메타, JSON-LD, sitemap, robots가 똑같이
  나왔다.
- 빌드는 3.5배 빨라지고, 설치물은 11분의 1로, 글 페이지 JS는 약 22분의 1로 줄었다.
- 코드 양은 거의 같다. 프레임워크가 하던 일을 직접 만든 만큼 컴포넌트가
  가벼워졌다.
- 잃은 것은 클라이언트 라우팅과 Next의 개발 도구다.

**글 몇십 편짜리 정적 블로그라면 정적 HTML과 작은 JS 모듈만으로 충분했다.**
글을 읽는 것이 주목적인 페이지에서 React와 Next.js 런타임을 포함한 약 183KB(gzip 기준)의 클라이언트 JavaScript가 반드시 필요한지 의문이 들었다.

반대로 페이지 사이를 자주 오가는 앱이거나, 서버 렌더링, 인증, API가 필요하다면
이야기가 다르다. 그때 직접 만들어야 할 부분은 더 많아진다.

프레임워크는 여러 개발자가 모여 오랜 시간 생산성, 보안, 최적화 등을 고민해서 만든 것이다.
앞으로 AI 시대에 이 부분이 어떻게 변할지 궁금해진다.

## 참고

- [TSConfig: jsxImportSource](https://www.typescriptlang.org/tsconfig/#jsxImportSource) — JSX를 어느 모듈의 함수로 바꿀지 정하는 옵션
- [Node.js: Subpath imports](https://nodejs.org/api/packages.html#subpath-imports) — package.json `imports`로 `#` 경로를 파일에 잇는 방법
- [Next.js: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) — RSC Payload와 Client Component hydration
- [Next.js: Static Exports](https://nextjs.org/docs/app/guides/static-exports) — `output: "export"`로 정적 사이트를 만드는 방법
- [Superpowers](https://github.com/obra/superpowers) — 설계·계획·서브에이전트 구현·리뷰 흐름을 제공하는 Claude Code 플러그인
