/** 다시 연결하기까지 기다리는 시간. 실패할수록 두 배로 늘린다. */
export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 30_000;
/** 여러 탭이 같은 순간에 몰려 붙지 않게 섞는 무작위 폭 (±20%). */
export const BACKOFF_JITTER = 0.2;

/** attempt는 0부터. 상한은 무작위 폭을 섞기 전 값에 건다. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** attempt);
  const jitter = (random() * 2 - 1) * BACKOFF_JITTER * base;
  return Math.round(base + jitter);
}
