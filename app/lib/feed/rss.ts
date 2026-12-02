/****************************************
 *
 * RSS 2.0 피드
 *
 * 요약만 담는다. 본문 HTML을 넣으면 리더가 CSS 없이 그려 Prism·차트·TOC가 깨진다.
 * 언어마다 따로 만든다 — 영어 독자가 한국어 글을 받지 않게.
 *
 * fs를 건드리지 않는 순수 함수만 둔다. 글을 읽는 건 라우트가 한다.
 *
 ****************************************/

import { SITE_URL } from "@/app/lib/site";
import { localePath } from "@/app/lib/i18n/paths";
import { SITE_COPY } from "@/app/lib/i18n/site-copy";
import { excerptOf } from "@/app/lib/posts/derive/excerpt";
import type { Lang, Post } from "@/app/lib/posts/types";

/** 피드 자신의 주소. 라우트 위치와 <head> 링크가 이 값 하나를 함께 쓴다. */
export function feedUrl(lang: Lang): string {
  return `${SITE_URL}${localePath(lang, "/feed.xml")}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * YYYY-MM-DD를 RFC 822 날짜로. 글 날짜는 한국에서 쓴 날이라 한국 자정으로 본다.
 *
 * 요일·월 약어를 직접 만든다. toLocaleString은 실행 환경의 로케일·ICU에 따라
 * 결과가 달라져 빌드 머신마다 피드가 바뀔 수 있다.
 */
export function toRfc822(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  // 요일만 구한다. UTC로 만들어야 빌드 머신의 시간대에 흔들리지 않는다.
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  return `${DAYS[weekday]}, ${String(day).padStart(2, "0")} ${MONTHS[month - 1]} ${year} 00:00:00 +0900`;
}

/** &를 가장 먼저 바꾼다. 나중에 바꾸면 앞서 만든 엔티티의 &까지 다시 바뀐다. */
function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function itemXml(post: Post, lang: Lang): string {
  const url = `${SITE_URL}${localePath(lang, `/${post.slug}`)}`;
  const categories = post.tags.map((tag) => `      <category>${escapeXml(tag)}</category>`);

  return [
    "    <item>",
    `      <title>${escapeXml(post.title)}</title>`,
    `      <link>${url}</link>`,
    `      <guid isPermaLink="true">${url}</guid>`,
    `      <pubDate>${toRfc822(post.date)}</pubDate>`,
    `      <description>${escapeXml(excerptOf(post))}</description>`,
    ...categories,
    "    </item>",
  ].join("\n");
}

/**
 * 한 언어의 피드 XML. posts는 그 언어로 걸러져 최신순으로 정렬된 채로 받는다.
 *
 * lastBuildDate는 빌드 시각이 아니라 가장 최근 글의 날짜다. 빌드 시각을 쓰면
 * 글이 그대로여도 배포할 때마다 피드가 바뀐다.
 */
export function buildRss(posts: Post[], lang: Lang): string {
  const copy = SITE_COPY[lang];
  const latest = posts.reduce<string | undefined>(
    (max, post) => (max === undefined || post.date > max ? post.date : max),
    undefined
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(copy.siteName)}</title>`,
    `    <link>${SITE_URL}${localePath(lang, "/")}</link>`,
    `    <description>${escapeXml(copy.home)}</description>`,
    `    <language>${lang}</language>`,
    ...(latest === undefined ? [] : [`    <lastBuildDate>${toRfc822(latest)}</lastBuildDate>`]),
    `    <atom:link href="${feedUrl(lang)}" rel="self" type="application/rss+xml"/>`,
    ...posts.map((post) => itemXml(post, lang)),
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}
