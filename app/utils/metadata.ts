import { Metadata } from "next";
import { SITE_URL } from "@/app/lib/site";
import { feedUrl } from "@/app/lib/feed/rss";
import { localePath } from "@/app/lib/i18n/paths";
import { SITE_COPY } from "@/app/lib/i18n/site-copy";
import type { Lang } from "@/app/lib/posts/types";

export interface MetadataOptions {
  title: string;
  description: string;
  /** 이 페이지의 언어. og:locale과 hreflang을 정한다. 기본값이 없다 — 빠뜨리면 컴파일이 실패한다. */
  lang: Lang;
  imageUrl?: string;
  type?: "article" | "website";
  /**
   * 언어 접두사를 뺀 경로 (예: "/swe-bench", "/about", "/").
   * 주어지면 canonical과 hreflang을 만든다. 없으면 둘 다 넣지 않는다 —
   * 틀린 canonical은 아예 없는 것보다 나쁘다.
   */
  path?: string;
  /** 반대 언어판이 있는가. 없으면 hreflang을 한쪽만 넣는다. */
  hasCounterpart?: boolean;
  /**
   * <title> 뒤에 " | iaman"을 붙인다. 글이 색인될 때마다 사이트 이름이 함께 쌓여
   * 브랜드 검색에 도움이 된다. og:title은 og:site_name이 따로 있어 글 제목만 둔다.
   */
  appendSiteName?: boolean;
}

const OG_LOCALE: Record<Lang, string> = {
  ko: "ko_KR",
  en: "en_US",
};

export function generateCommonMetadata(options: MetadataOptions): Metadata {
  const {
    title,
    description,
    imageUrl = `${SITE_URL}/default-thumbnail.png`,
    type = "article",
    lang,
    path,
    hasCounterpart = false,
    appendSiteName = false,
  } = options;

  const documentTitle = appendSiteName
    ? `${title} | ${SITE_COPY[lang].siteName}`
    : title;

  // 피드 링크는 모든 페이지에 넣는다. layout에만 두면 자기 alternates를 가진 페이지에서
  // Next 메타데이터 병합이 layout의 alternates를 통째로 덮어 링크가 사라진다.
  const feed = { types: { "application/rss+xml": feedUrl(lang) } };

  const alternates =
    path === undefined
      ? feed
      : {
          canonical: `${SITE_URL}${localePath(lang, path)}`,
          // 반대판이 없으면 자기 자신만 적는다. 없는 주소를 가리키면 구글이 오류로 본다.
          languages: hasCounterpart
            ? {
                ko: `${SITE_URL}${localePath("ko", path)}`,
                en: `${SITE_URL}${localePath("en", path)}`,
              }
            : { [lang]: `${SITE_URL}${localePath(lang, path)}` },
          ...feed,
        };

  return {
    title: documentTitle,
    description,
    alternates,
    openGraph: {
      title,
      description,
      siteName: SITE_COPY[lang].siteName,
      // 크기는 적지 않는다. 글마다 대표 이미지가 달라 실제 크기를 여기서 알 수 없고,
      // 틀린 값을 적으면 공유 카드가 잘리거나 큰 이미지 카드로 안 잡힌다.
      images: [{ url: imageUrl, alt: title }],
      locale: OG_LOCALE[lang],
      type,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true },
    },
  };
}
