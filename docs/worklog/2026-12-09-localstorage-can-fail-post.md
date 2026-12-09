# 2026-12-09 localStorage 실패 처리 글 초안

글: `content/posts/ko/2026/12/localstorage-can-fail.md` (`draft: true`, 태그 `javascript` `browser`)

## 진행

1. 사용자가 준 목차와 요구사항으로 섹션별 핵심 메시지를 정하고 승인받았다
2. researcher가 MDN·WHATWG·WebKit·OWASP·React 문서로 사실을 확인했다 (`.local/posts/localstorage-can-fail/research.md`)
3. article-writer가 초안을 썼다
4. 글 속 ts/tsx 코드를 모두 뽑아 `tsc --strict`로 검사하고, wrapper 동작을 `npx tsx`로 돌렸다
5. technical-reviewer 검토 (`.local/posts/localstorage-can-fail/review.md`), 지적 11개를 모두 반영했다
6. 도입을 이 블로그의 next-themes(`blog-Theme`) 이야기로 바꿨다 (사용자 요청)

## 코드 검증에서 고친 것

- 5절 `getLocalStorage`: `Storage | undefined`를 `Storage | null`로 반환하는 타입 오류. `if` 블록으로 바꿨다
- 실행 확인: quota → `{ ok: false, reason: "quota" }`, SecurityError → `unavailable`, 서버에서는 `unavailable`
- 예외를 던지는 전역 getter에 `typeof`를 써도 예외가 난다 (4절 근거)
- next-themes 0.4.6 소스가 `setItem`/`getItem`을 `try/catch`로 감싼다 (`src/index.tsx`, `dist/index.mjs`)

## 검토에서 고친 것

| 위치 | 처음 | 고친 뒤 |
| --- | --- | --- |
| 1·3절 용량 | "MDN 기준 5 MiB, 단위 확인 못 함" | WHATWG Storage Standard 권장 quota 5 MiB(바이트) |
| 1절 sessionStorage | "탭마다 따로", "닫으면 사라짐" | 새 탭 복사, 세션 복원 예외를 붙였다 |
| 2절 서드파티 iframe | "실패가 아니다" | 서드파티 쿠키 차단 시 SecurityError 가능 (Chromium 문서, 현재 동작은 미확인) |
| 3절 QuotaExceededError | "지금은 하위 클래스" | Chrome·Edge 138+만 지원, 그래서 `name`으로 판별 |
| 4절 SSR | "서버에서 ReferenceError" | Node 24까지. Node 25부터 전역 localStorage가 생겨 `typeof`를 통과한 뒤 실패 |
| 도입·5절 | "일주일 뒤 사라짐" | ITP 조건과 달라 완화 |
| 9절 OWASP | 이유를 바꿔 붙인 곳 3개 | 원문 뜻대로 (민감 정보 전반, httpOnly는 완화 수단, 신뢰하지 말 이유는 XSS) |

## 확인하지 못해 단정하지 않은 것

- Chrome·Firefox에서 쿠키·사이트 데이터를 막았을 때의 실제 동작 (MDN도 "probably")
- WebKit 프라이빗 모드 수정(2017-04)이 실린 Safari 버전
- Firefox 예외 코드 1014 — 본문에서 뺐다

## 남은 일

- 썸네일 (새 모티프 제안: 막힘·가득 참·비어 감 상자 세 개가 wrapper 하나로 모이는 그림, 사용자 확인 대기)
- 영어판, 공개 여부는 사용자가 정한다
- `pnpm fonts`로 새 글자 8개(꽉 빗 젯 찬 쿠 킴 흩 힘)를 subset에 넣었다
