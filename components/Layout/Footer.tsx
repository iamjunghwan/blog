"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { localePath } from "@/app/lib/i18n/paths";
import { messages } from "@/app/lib/i18n/messages";
import { formatCount } from "@/app/lib/analytics/totalUsers";
import type { Lang } from "@/app/lib/posts/types";

/** totalUsers: 빌드 때 content/stats.json에서 읽은 값 (RootShell이 넘긴다). 없으면 null. */
export default function Footer({ lang, totalUsers }: { lang: Lang; totalUsers: number | null }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return null;
  }

  const label = totalUsers === null ? null : messages(lang).totalUsersLabel(formatCount(totalUsers));

  return (
    <footer>
      <div className="pt-10 pb-10 flex flex-col items-center">
        <div className="flex">
          <div className="mr-2"> © 2026</div>
          <div className="w-px bg-[#d3d5d7] mx-2"></div>
          <div className="mr-2"> iaman </div>
          <div className="w-px bg-[#d3d5d7] mx-2"></div>
          <div>
            <Link href={localePath(lang, "/")}>https://iaman.kr</Link>
          </div>
        </div>
        {totalUsers !== null && label !== null && (
          <div className="mt-2 text-sm text-gray-500 dark:text-gray-400" title={label}>
            <span aria-hidden="true">👥 {formatCount(totalUsers)}</span>
            <span className="sr-only">{label}</span>
          </div>
        )}
      </div>
    </footer>
  );
}
