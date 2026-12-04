import { test } from "node:test";
import assert from "node:assert/strict";
import { generateCommonMetadata } from "@/app/utils/metadata";

test("path가 없어도 언어별 피드 링크를 넣는다", () => {
  const metadata = generateCommonMetadata({ title: "t", description: "d", lang: "en" });

  assert.deepEqual(metadata.alternates?.types, {
    "application/rss+xml": "https://iaman.kr/en/feed.xml",
  });
  // canonical은 여전히 path가 있을 때만 넣는다
  assert.equal(metadata.alternates?.canonical, undefined);
});

test("path가 있으면 canonical과 피드 링크를 함께 넣는다", () => {
  const metadata = generateCommonMetadata({
    title: "t",
    description: "d",
    lang: "ko",
    path: "/hello",
  });

  assert.equal(metadata.alternates?.canonical, "https://iaman.kr/hello");
  assert.deepEqual(metadata.alternates?.types, {
    "application/rss+xml": "https://iaman.kr/feed.xml",
  });
});

test("appendSiteName이면 <title>에만 사이트 이름을 붙인다", () => {
  const metadata = generateCommonMetadata({
    title: "글 제목",
    description: "d",
    lang: "ko",
    appendSiteName: true,
  });

  assert.equal(metadata.title, "글 제목 | iaman");
  // 공유 카드 제목은 og:site_name이 따로 있어 글 제목 그대로 둔다
  assert.equal((metadata.openGraph as { title?: string }).title, "글 제목");
});

test("appendSiteName이 없으면 title을 그대로 둔다", () => {
  const metadata = generateCommonMetadata({ title: "t", description: "d", lang: "en" });

  assert.equal(metadata.title, "t");
});
