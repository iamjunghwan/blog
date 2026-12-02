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
