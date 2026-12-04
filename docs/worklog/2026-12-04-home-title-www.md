# 홈 title과 www 리디렉트

## 배경

구글에서 "iaman"으로 검색하면 잘 나오지 않는다. 운영 사이트를 확인하니 robots·sitemap·canonical·hreflang은 정상이었다.
걸린 것은 두 가지다.

- 홈 `<title>`이 `iaman` 한 단어뿐이다. 구글이 흔한 말("I am an…", "Iman")로 읽기 쉽다
- `https://www.iaman.kr`이 Cloudflare 522를 낸다

## 한 일

- `SITE_COPY`에 `homeTitle`을 더하고 ko·en 홈이 쓰게 했다
  - ko `iaman | 프론트엔드 개발 블로그`, en `iaman | Frontend Engineering Blog`
  - og:title도 같이 바뀐다. `siteName`(og:site_name, JSON-LD)은 `iaman` 그대로
  - 언어별 layout의 기본 title `iaman`은 두었다 (404 등 제목 없는 페이지용)
- 글 페이지 `<title>`을 `글 제목 | iaman`으로 바꿨다 (`generateCommonMetadata`의 `appendSiteName`)
  - og:title은 og:site_name이 따로 있어 글 제목 그대로 둔다
  - 목록·About은 이미 `Posts by iaman`, `About by iaman`이라 그대로
- www 리디렉트는 Cloudflare 대시보드 설정이라 사용자가 한다 (저장소 밖)

## 확인

- `pnpm test` 223개 통과 (appendSiteName 테스트 2개 추가), `tsc --noEmit` 통과
- `pnpm build` 결과 `out/`에서 홈·글(ko/en)의 `<title>`과 og:title 확인
