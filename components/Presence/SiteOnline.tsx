"use client";

import { usePresence } from "./PresenceProvider";
import { shouldShow } from "@/app/lib/presence/display";
import { messages } from "@/app/lib/i18n/messages";
import type { Lang } from "@/app/lib/posts/types";

/**
 * 헤더의 "7명 접속 중"
 *
 * compact: 모바일 헤더는 자리가 좁아 초록 점과 숫자만 보인다.
 * 문구는 화면 읽기 프로그램과 길게 눌렀을 때의 title로 남긴다.
 */
export default function SiteOnline({ lang, compact = false }: { lang: Lang; compact?: boolean }) {
  const { site } = usePresence();
  if (!shouldShow(site)) return null;

  const label = messages(lang).siteOnline(site);

  return (
    <span
      className="flex items-center px-2 text-sm text-gray-500 dark:text-gray-400"
      title={compact ? label : undefined}
    >
      <span aria-hidden="true" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-green-500"></span>
      {compact ? (
        <>
          <span aria-hidden="true">{site}</span>
          <span className="sr-only">{label}</span>
        </>
      ) : (
        label
      )}
    </span>
  );
}
