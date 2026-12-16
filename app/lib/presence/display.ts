/** 이 수 이상일 때만 보인다. 혼자 읽을 때 "1명"이 떠 있으면 오히려 썰렁하다. */
export const MIN_VISIBLE = 2;

export function shouldShow(n: number | null): n is number {
  return n !== null && n >= MIN_VISIBLE;
}
