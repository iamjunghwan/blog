"use client";

import { usePresence } from "./PresenceProvider";
import { shouldShow } from "@/app/lib/presence/display";
import { messages } from "@/app/lib/i18n/messages";
import type { Lang } from "@/app/lib/posts/types";

/** 헤더의 "7명 접속 중" */
export default function SiteOnline({ lang }: { lang: Lang }) {
  const { site } = usePresence();
  if (!shouldShow(site)) return null;

  return (
    <span className="flex items-center px-2 text-sm text-gray-500 dark:text-gray-400">
      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500"></span>
      {messages(lang).siteOnline(site)}
    </span>
  );
}
