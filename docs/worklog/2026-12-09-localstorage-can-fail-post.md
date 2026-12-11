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

## 초안 커밋 뒤 고친 것 (2026-12-10)

- 3절에 "블로그에서 QuotaExceededError 강제해 보기"를 더했다. 사용자가 로컬 dev 서버의 Chrome 콘솔에서 직접 돌린 결과다
  - 1K 단위로만 채웠을 때는 남은 틈에 `blog-Theme`(14자)이 들어가 저장이 성공했다. 크기를 반씩 줄여 1자까지 채우자 실패했다
  - 키+값 문자 수 5,242,879에서 멈췄다 (5 × 2^20 − 1). 스펙은 바이트 기준이라 단위가 다르다고 적었다
  - 가득 찬 상태에서 테마 토글 → 화면은 바뀌고 새로고침하면 돌아온다. 콘솔 오류 없음
- 7절의 "접근 지점을 한 곳에 모으는 이유" 표를 지웠다. 출처 없는 판단이라 사용자가 신뢰하기 어렵다고 했다. 근거 있는 훅 코드는 남기고 소제목을 "React 훅으로 연결하기"로 바꿨다
- 7절에 "useSyncExternalStore는 언제, 왜 쓰나"를 더했다. react.dev 문서를 다시 읽고 확인한 것만 썼다. tearing은 문서에 없어 넣지 않았다
- 전체 검토에서 고친 것
  - 8·9절이 같은 `draft` 키를 문자열과 JSON 객체로 다르게 썼다 → 9절 예시를 `settings`로 바꿨다
  - 8절 "실패하면 기본값 유지" → 이전 값에 머문다. next-themes와 동작 차이도 적었다
  - 5절 "MDN 예제를 옮기면" → 서버 검사는 더한 것이라고 밝혔다
  - 도입 문장 다듬기, 참고에 next-themes 소스 링크 추가

## 영어판과 썸네일 (2026-12-11)

- 영어판 `content/posts/en/2026/12/localstorage-can-fail.md`. 소제목·표·코드블록 수를 원문과 맞췄다 (h2 11, h3 9, 표 5)
  - 실험 코드의 `console.log` 문자열과 출력 블록의 한국어 라벨은 영어로 옮겼다. 숫자(5,242,879)는 그대로다
  - `saveDraft`의 사용자 안내 문구도 영어로 옮겼다
- 썸네일: 새 모티프 `Fallible`(색 `#dc2626`). 막힘(가위표)·가득 참·점선으로 흐려짐 상자 셋이 체크가 있는 wrapper 하나로 모인다

## 남은 일

- 공개 여부는 사용자가 정한다
- `pnpm fonts`로 새 글자 8개(꽉 빗 젯 찬 쿠 킴 흩 힘)를 subset에 넣었다
