/****************************************
 *
 * 화면 문자열 사전
 *
 * i18n 라이브러리를 쓰지 않는다. 갈라지는 문자열이 아래가 전부라 객체 두 개면
 * 충분하고, 라이브러리는 번들만 키운다.
 *
 * Posts / About / The Latest Article 은 한국어 화면에서도 영어라 양쪽이 같다.
 *
 ****************************************/

import type { Lang } from "@/app/lib/posts/types";

type Messages = {
  allPosts: string;
  searchPlaceholder: string;
  openMenu: string;
  closeMenu: string;
  noResults: string;
  /** 아직 검색어를 넣지 않았을 때. 전체 목록을 뿌리는 대신 이걸 보여 준다. */
  searchHint: string;
  searchLabel: string;
  searchTitle: string;
  switchTo: string;
  today: string;
  yesterday: string;
  daysAgo: (days: number) => string;
  carouselLabel: string;
  prevSlide: string;
  nextSlide: string;
  slidePosition: (current: number, total: number) => string;
  goToSlide: (n: number) => string;
  aboutRole: string;
  aboutAsks: string;
  /** "2025.03" 을 받는다. */
  aboutSince: (yearMonth: string) => string;
  /** 아티클 페이지의 맨 위로 버튼. 화면에는 아이콘만 보이고 이 문구는 aria-label이다. */
  scrollToTop: string;
  /** 각주의 되돌아가기 링크(화살표 기호) 이름. aria-label로만 쓴다. */
  footnoteBack: string;
  /** 글 메타 줄의 실시간 독자 수 */
  postReaders: (n: number) => string;
  /** 헤더의 사이트 전체 접속자 수 */
  siteOnline: (n: number) => string;
  /** 푸터 누적 사용자 수. 화면에는 👥와 숫자만 보이고 이 문구는 sr-only·title이다. */
  totalUsersLabel: (formatted: string) => string;
};

export const MESSAGES: Record<Lang, Messages> = {
  ko: {
    allPosts: "모든 글 보기 →",
    searchPlaceholder: "검색어를 입력하세요",
    openMenu: "메뉴 열기",
    closeMenu: "메뉴 닫기",
    noResults: "검색 결과가 없습니다.",
    searchHint: "글 제목으로 찾습니다. 검색어를 입력해 보세요.",
    searchLabel: "검색",
    searchTitle: "아티클 검색",
    switchTo: "English로 보기",
    today: "오늘",
    yesterday: "어제",
    daysAgo: (days) => `${days}일 전`,
    carouselLabel: "최신 글",
    prevSlide: "이전 글",
    nextSlide: "다음 글",
    slidePosition: (current, total) => `${total}개 중 ${current}번째`,
    goToSlide: (n) => `${n}번째 글로 이동`,
    aboutRole: "Frontend Engineer",
    aboutAsks: "why?",
    // 이 줄은 한국어 화면에서도 영어다. 패널 안이 코드라서, 주석도 코드처럼
    // 읽히는 편이 자연스럽다. allPosts / About 를 양쪽에서 영어로 두는 것과 같다.
    aboutSince: (yearMonth) => `writing since ${yearMonth}`,
    scrollToTop: "맨 위로",
    footnoteBack: "본문으로",
    postReaders: (n) => `지금 ${n}명이 읽는 중`,
    siteOnline: (n) => `${n}명 접속 중`,
    totalUsersLabel: (formatted) => `지금까지 다녀간 사람 ${formatted}명`,
  },
  en: {
    allPosts: "All posts →",
    searchPlaceholder: "Search posts",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    noResults: "No results found.",
    searchHint: "Searches post titles. Start typing.",
    searchLabel: "Search",
    searchTitle: "Search articles",
    switchTo: "한국어로 보기",
    today: "Today",
    yesterday: "Yesterday",
    daysAgo: (days) => `${days} days ago`,
    carouselLabel: "Latest articles",
    prevSlide: "Previous article",
    nextSlide: "Next article",
    slidePosition: (current, total) => `${current} of ${total}`,
    goToSlide: (n) => `Go to article ${n}`,
    aboutRole: "Frontend Engineer",
    aboutAsks: "why?",
    aboutSince: (yearMonth) => `writing since ${yearMonth}`,
    scrollToTop: "Back to top",
    footnoteBack: "Back to content",
    postReaders: (n) => `${n} reading now`,
    siteOnline: (n) => `${n} online`,
    totalUsersLabel: (formatted) => `${formatted} visitors so far`,
  },
};

export function messages(lang: Lang): Messages {
  return MESSAGES[lang];
}
