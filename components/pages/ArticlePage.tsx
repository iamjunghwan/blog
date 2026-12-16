import { notFound } from "next/navigation";
import { allPosts } from "@/app/lib/posts/load/repository";
import { postBySlug, postsIn } from "@/app/lib/posts/query/queries";
import { renderPostBody } from "@/app/lib/posts/render/render";
import ArticleContent from "@/components/Article/ArticleContent";
import { JsonLd, blogPostingJsonLd } from "@/app/lib/seo/json-ld";
import type { Lang } from "@/app/lib/posts/types";

const ArticlePage = ({ lang, slug }: { lang: Lang; slug: string }) => {
  // 반드시 그 언어의 글에서 찾는다. 두 언어판은 slug이 같아서, 전체에서 찾으면
  // 정렬상 앞서는 쪽이 잡혀 한국어 주소가 영어 본문을 내보낸다.
  const post = postBySlug(postsIn(allPosts(), lang), slug);

  if (post === undefined) {
    notFound();
  }

  return (
    <>
      <JsonLd data={blogPostingJsonLd(post, lang)} />
      <ArticleContent
        content={renderPostBody(post.body, lang)}
        slug={post.slug}
        date={post.date}
        tags={post.tags}
        lang={lang}
      />
    </>
  );
};

export default ArticlePage;
