import { allPosts } from "@/app/lib/posts/load/repository";
import { postsIn } from "@/app/lib/posts/query/queries";
import { buildRss } from "@/app/lib/feed/rss";

// 정적 export에서는 Route Handler도 빌드 타임에 고정된 파일로 내보낸다고 Next에 명시해야 한다.
export const dynamic = "force-static";

// 이 응답 헤더는 dev 서버에서만 쓰인다. 정적 export는 본문만 파일로 남기므로,
// 배포에서의 Content-Type은 public/_headers가 정한다.
export function GET() {
  return new Response(buildRss(postsIn(allPosts(), "en"), "en"), {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
