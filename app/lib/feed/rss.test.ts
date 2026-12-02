import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRss, feedUrl, toRfc822 } from "@/app/lib/feed/rss";
import type { Post } from "@/app/lib/posts/types";

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    slug: "hello",
    title: "Hello",
    date: "2026-12-02",
    tags: ["javascript"],
    draft: false,
    lang: "ko",
    fileName: "2026/12/hello.md",
    body: "# Hello\n\n---\n\n첫 문단이다.",
    ...overrides,
  };
}

test("feedUrl은 언어별 피드 절대 URL을 준다", () => {
  assert.equal(feedUrl("ko"), "https://iaman.kr/feed.xml");
  assert.equal(feedUrl("en"), "https://iaman.kr/en/feed.xml");
});

test("toRfc822는 한국 시간 자정 기준 RFC 822 날짜를 준다", () => {
  assert.equal(toRfc822("2026-12-02"), "Wed, 02 Dec 2026 00:00:00 +0900");
  assert.equal(toRfc822("2026-01-01"), "Thu, 01 Jan 2026 00:00:00 +0900");
});

test("XML 선언과 atom self 링크가 있다", () => {
  const xml = buildRss([makePost()], "ko");

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">'));
  assert.ok(
    xml.includes(
      '<atom:link href="https://iaman.kr/feed.xml" rel="self" type="application/rss+xml"/>'
    )
  );
  assert.ok(xml.includes("<language>ko</language>"));
});

test("제목의 &와 <를 이스케이프한다", () => {
  const xml = buildRss([makePost({ title: "A & B <C>" })], "ko");

  assert.ok(xml.includes("<title>A &amp; B &lt;C&gt;</title>"));
  assert.ok(!xml.includes("A & B"));
});

test("따옴표도 바꾸고, &를 가장 먼저 바꾼다", () => {
  // &가 나중에 바뀌면 앞서 만든 &quot; 같은 엔티티의 &까지 다시 바뀐다.
  const xml = buildRss([makePost({ title: `"x" 'y' &amp;` })], "ko");

  assert.ok(xml.includes("<title>&quot;x&quot; &apos;y&apos; &amp;amp;</title>"));
});

test("en 글의 link와 guid는 /en 경로다", () => {
  const xml = buildRss([makePost({ lang: "en" })], "en");

  assert.ok(xml.includes("<link>https://iaman.kr/en/hello</link>"));
  assert.ok(xml.includes('<guid isPermaLink="true">https://iaman.kr/en/hello</guid>'));
  assert.ok(xml.includes("<link>https://iaman.kr/en</link>"));
});

test("description이 있으면 그것을, 없으면 본문 발췌를 쓴다", () => {
  const withDesc = buildRss([makePost({ description: "직접 쓴 설명" })], "ko");
  const withoutDesc = buildRss([makePost()], "ko");

  assert.ok(withDesc.includes("<description>직접 쓴 설명</description>"));
  assert.ok(withoutDesc.includes("<description>첫 문단이다.</description>"));
});

test("태그마다 category가 하나씩 있다", () => {
  const xml = buildRss([makePost({ tags: ["react", "nextjs"] })], "ko");

  assert.ok(xml.includes("<category>react</category>"));
  assert.ok(xml.includes("<category>nextjs</category>"));
});

test("pubDate와 lastBuildDate는 가장 최근 글의 날짜를 쓴다", () => {
  const xml = buildRss(
    [makePost({ slug: "new", date: "2026-12-02" }), makePost({ slug: "old", date: "2026-01-01" })],
    "ko"
  );

  assert.ok(xml.includes("<lastBuildDate>Wed, 02 Dec 2026 00:00:00 +0900</lastBuildDate>"));
  assert.ok(xml.includes("<pubDate>Thu, 01 Jan 2026 00:00:00 +0900</pubDate>"));
  // 받은 순서(최신순)를 그대로 둔다
  assert.ok(xml.indexOf("/new</link>") < xml.indexOf("/old</link>"));
});

test("글이 없으면 item과 lastBuildDate 없이 channel만 나온다", () => {
  const xml = buildRss([], "ko");

  assert.ok(xml.includes("<channel>"));
  assert.ok(xml.includes("</channel>"));
  assert.ok(!xml.includes("<item>"));
  assert.ok(!xml.includes("<lastBuildDate>"));
});
