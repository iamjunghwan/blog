import { allPosts } from "@/app/lib/posts/load/repository";
import { postsIn } from "@/app/lib/posts/query/queries";
import { buildRss } from "@/app/lib/feed/rss";

// 정적 export에서는 Route Handler도 빌드 타임에 고정된 파일로 내보낸다고 Next에 명시해야 한다.
export const dynamic = "force-static";

export function GET() {
  return new Response(buildRss(postsIn(allPosts(), "en"), "en"), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
