# 의존성 취약점 정리

## 배경

GitHub Dependabot에 열린 경고가 87건 있었다. `pnpm audit`로는 패키지 18개에서 92건이 나왔다
(low 8, moderate 39, high 44, critical 1). 대부분은 eslint·tailwindcss·next·cheerio·gray-matter가
끌어오는 하위 의존성이다. 정적 사이트라 모두 빌드·개발 때만 돈다.

## 한 일

- `pnpm update`로 lock 파일을 허용 범위 안에서 갱신했다 (package.json의 범위도 설치된 버전으로 올라갔다)
- lint 패키지를 `devDependencies`로 옮겼다. `eslint-config-next`는 15.1.6에서 next와 같은 16.4.6으로 맞췄다
  - 16부터 flat config를 직접 내보내서 `eslint.config.mjs`를 새 형식으로 바꾸고 `@eslint/eslintrc`(FlatCompat)를 뺐다
  - Next 16에서 `next lint`가 없어져 `lint` 스크립트를 `eslint .`으로 바꿨다
  - 새로 들어온 `react-hooks/set-state-in-effect`는 껐다. 브라우저에서만 아는 값("N일 전", NEW, 테마)을
    마운트 뒤 effect에서 넣는 것이 정적 export에서 의도한 패턴이다
- 범위 안 업데이트로 안 풀리는 두 건은 `pnpm-workspace.yaml`의 `overrides`로 같은 메이저 안에서 막았다
  - `postcss-selector-parser@6` → `^6.1.5` (@tailwindcss/typography가 6.0.10으로 고정)
  - `yaml@2` → `^2.8.3`
  - 처음엔 package.json `pnpm.overrides`에 넣었다가 "no longer read" 경고를 보고 옮겼다
  - 정정: 그 경고는 전역 pnpm 11.15.1이 찍은 것이다. 이 저장소는 `packageManager`로 10.28.2를 쓰고,
    시험 프로젝트로 확인하니 10.28.2는 package.json의 overrides도 적용한다. pnpm 11부터 읽지 않으므로
    `pnpm-workspace.yaml`에 두는 것은 그대로 맞다

## 확인

- `pnpm audit`: 92건 → 0건
- `pnpm test` 223개 통과, `tsc --noEmit` 통과, `pnpm lint` 오류 0 (경고 6, 기존 `<img>` 등)
- `pnpm build` 결과를 업데이트 전 빌드와 비교
  - HTML 107개, 정적 파일 목록 같음
  - 페이지별 `<main>`, 메타·canonical·hreflang·JSON-LD, 본문 텍스트 같음
    (한 페이지에서 `next-size-adjust` 메타 위치만 달라짐. 전후 모두 107개 페이지에 있다)
  - sitemap.xml, robots.txt, feed.xml(ko/en) 같음
- JS 청크·빌드 ID는 버전이 바뀌어 전부 달라졌다 (예상한 차이)
