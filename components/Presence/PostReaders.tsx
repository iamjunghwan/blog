"use client";

import { useEffect } from "react";
import { usePresence } from "./PresenceProvider";
import { shouldShow } from "@/app/lib/presence/display";
import { messages } from "@/app/lib/i18n/messages";
import type { Lang } from "@/app/lib/posts/types";

/** 글 메타 줄 끝의 "지금 3명이 읽는 중". 마운트되는 동안 이 글을 보고 있다고 알린다. */
export default function PostReaders({ slug, lang }: { slug: string; lang: Lang }) {
  const { post, enter, leave } = usePresence();

  useEffect(() => {
    enter(slug);
    return () => leave(slug);
  }, [slug, enter, leave]);

  if (!shouldShow(post)) return null;

  return (
    <span className="flex items-center text-sm text-gray-500 dark:text-gray-400">
      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500"></span>
      {messages(lang).postReaders(post)}
    </span>
  );
}
