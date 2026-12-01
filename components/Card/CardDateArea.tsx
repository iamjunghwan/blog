/****************************************
 *
 * CardDateArea : 아티클 날짜 atomic 컴포넌트
 *
 * 절대 날짜는 서버에서, 상대 표기는 브라우저에서 붙인다.
 * 이 블로그는 output: "export" 정적 사이트라 빌드 시점에 "N일 전"을 계산하면
 * 배포 순간의 값이 HTML에 박힌다. 글이 한 달에 한 편꼴이라 "2일 전"이 한 달 내내
 * 서 있게 된다. 첫 렌더를 서버와 똑같이 맞춰 hydration 경고도 피한다.
 *
 * showNew를 켜면 최근 글에 NEW 배지를 붙인다. 같은 이유로 브라우저에서 정한다.
 *
 ****************************************/
"use client";

import { useEffect, useState } from "react";
import { isNew, relativeLabel } from "@/app/lib/date/relative";
import type { Lang } from "@/app/lib/posts/types";

interface CardDateAreaProps {
  date: string;
  className?: string;
  lang: Lang;
  /** 최근 NEW_LIMIT_DAYS일 안의 글이면 NEW 배지를 붙인다 (목록 전용) */
  showNew?: boolean;
}

const CardDateArea = ({
  date,
  className = "flex items-center mb-4",
  lang,
  showNew = false,
}: CardDateAreaProps) => {
  const [relative, setRelative] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    const now = new Date();
    setRelative(relativeLabel(date, now, lang));
    setFresh(showNew && isNew(date, now));
  }, [date, lang, showNew]);

  return (
    <div className={className}>
      <time className="text-gray-500 dark:text-gray-400" dateTime={date}>
        {date}
        {relative !== null && ` (${relative})`}
      </time>
      {fresh && (
        <span className="ml-2 rounded-full bg-blue-600 px-2 py-0.5 text-[0.6875rem] font-bold leading-none tracking-wide text-white dark:bg-blue-500">
          NEW
        </span>
      )}
    </div>
  );
};

export default CardDateArea;
