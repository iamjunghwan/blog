# RSS 피드 설계

- 날짜: 2026-12-02
- 범위: blog (Next판)

## 목적

RSS 리더로 새 글을 구독할 수 있게 한다. 언어마다 따로 피드를 둔다.

## 결정 사항

| 항목 | 결정 |
|---|---|
| 형식 | RSS 2.0. 라이브러리 없이 문자열로 만든다 |
| 내용 | 요약만. 본문 HTML은 넣지 않는다 (리더가 CSS를 쓰지 않아 Prism·차트·TOC가 깨진다) |
| 언어 | 언어마다 따로. `/feed.xml`(ko), `/en/feed.xml`(en) |
| 글 수 | 전부. 최신순 |
| draft | 따로 거르지 않는다. `allPosts()`가 프로덕션 빌드에서 이미 뺀다 (dev에서는 보이고, 사이트 다른 부분도 같다) |
| 자동 탐지 | 모든 페이지 `<head>`에 `<link rel="alternate" type="application/rss+xml">` |
| 화면 링크 | 이번에는 넣지 않는다 |

## 구성

```text
app/lib/feed/rss.ts              buildRss(posts, lang): string — 순수 함수, XML 조립은 여기서만
app/lib/feed/rss.test.ts         단위 테스트
app/(ko)/feed.xml/route.ts       GET → buildRss(postsIn(allPosts(), "ko"), "ko")
app/(en)/en/feed.xml/route.ts    GET → buildRss(postsIn(allPosts(), "en"), "en")
app/utils/metadata.ts            generateCommonMetadata가 alternates.types에 언어별 피드를 넣는다
```

### 라우트

- `export const dynamic = "force-static"`. 정적 export에서 Route Handler를 빌드 타임에 파일로 만들려면 꼭 있어야 한다 (`node_modules/next/dist/docs/01-app/02-guides/static-exports.md`, Route Handlers 절)
- 응답 헤더는 `Content-Type: application/rss+xml; charset=utf-8`
- 피드 URL은 `SITE_URL + localePath(lang, "/feed.xml")`로 만든다. `rss.ts`가 `feedUrl(lang)`으로 내보내서 라우트와 메타데이터가 같은 값을 쓴다

### 피드 내용

| 요소 | 값 |
|---|---|
| `channel/title` | `SITE_COPY[lang].siteName` |
| `channel/link` | `SITE_URL + localePath(lang, "/")` |
| `channel/description` | `SITE_COPY[lang].home` |
| `channel/language` | `ko` / `en` |
| `channel/lastBuildDate` | 가장 최근 글의 date. 글이 없으면 넣지 않는다. 빌드 시각을 쓰지 않는다 — 글이 그대로인데 빌드마다 바뀐다 |
| `channel/atom:link` | `rel="self"`, `type="application/rss+xml"`, `href`는 `feedUrl(lang)`. 루트에 `xmlns:atom="http://www.w3.org/2005/Atom"` |
| `item/title` | `post.title` |
| `item/link` | `SITE_URL + localePath(lang, "/" + slug)` |
| `item/guid` | link와 같은 값, `isPermaLink="true"` |
| `item/pubDate` | `date`(YYYY-MM-DD)를 RFC 822로. 한국 시간 자정 기준 `+0900` (예: `Wed, 02 Dec 2026 00:00:00 +0900`). 요일·월은 영어 약어로 직접 만든다 — `toLocaleString`은 실행 환경에 따라 달라진다 |
| `item/description` | `excerptOf(post)` — `description`이 있으면 그것, 없으면 본문 발췌 |
| `item/category` | 태그마다 하나 |

- 텍스트 값은 모두 `& < > " '`를 엔티티로 바꾼다. `&`를 맨 먼저 바꾼다
- 첫 줄은 `<?xml version="1.0" encoding="UTF-8"?>`

### 자동 탐지

- `generateCommonMetadata`가 `path` 유무와 관계없이 항상 `alternates.types = { "application/rss+xml": feedUrl(lang) }`를 넣는다. canonical·languages는 지금처럼 `path`가 있을 때만 넣는다
- layout에만 두지 않는 이유: 페이지가 자기 `alternates`를 정의하면 Next 메타데이터 병합에서 layout의 `alternates`가 통째로 덮인다. 모든 페이지가 거치는 함수 한 곳에 둔다

## 테스트

`app/lib/feed/rss.test.ts` (node:test):

- 제목에 `&`, `<`가 있으면 이스케이프된다
- pubDate가 `Wed, 02 Dec 2026 00:00:00 +0900` 형식이다
- en 글의 link·guid가 `https://iaman.kr/en/<slug>`이다
- `description`이 있으면 그것을, 없으면 본문 발췌를 쓴다
- 태그마다 `<category>`가 하나씩 있다
- 글이 없으면 item 없이 유효한 channel이 나오고 `lastBuildDate`가 없다
- `feedUrl("ko")`는 `https://iaman.kr/feed.xml`, `feedUrl("en")`는 `https://iaman.kr/en/feed.xml`

메타데이터: `generateCommonMetadata`가 `path`가 있을 때와 없을 때 모두 `alternates.types`에 언어별 피드를 넣는지 확인한다.

빌드 확인: `pnpm test` → `pnpm build` 뒤 `out/feed.xml`, `out/en/feed.xml`이 생기고 XML로 파싱되며, `out/index.html` `<head>`에 피드 링크가 있다.
