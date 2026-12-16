/****************************************
 *
 * pnpm stats — GA4 누적 사용자 수를 content/stats.json에 쓴다
 *
 * GitHub Actions(.github/workflows/stats.yml)가 매일 돌린다.
 * 환경변수 GA4_SA_KEY에 서비스 계정 키 JSON 전체가 있어야 한다.
 * 값이 그대로면 파일을 건드리지 않는다 — 워크플로가 커밋할 것이 없게 된다.
 *
 ****************************************/
import fs from "node:fs";
import {
  ANALYTICS_READONLY_SCOPE,
  fetchAccessToken,
  parseServiceAccountKey,
  signJwt,
} from "@/app/lib/analytics/serviceAccount";
import { fetchTotalUsers } from "@/app/lib/analytics/totalUsers";
import { loadSiteStats, STATS_FILE } from "@/app/lib/posts/load/repository";

async function main(): Promise<void> {
  const raw = process.env.GA4_SA_KEY;
  if (!raw) {
    throw new Error("GA4_SA_KEY 환경변수가 없습니다");
  }
  const key = parseServiceAccountKey(raw);
  const assertion = signJwt(key, ANALYTICS_READONLY_SCOPE, Math.floor(Date.now() / 1000));
  const token = await fetchAccessToken(assertion);
  const totalUsers = await fetchTotalUsers(token);

  const current = loadSiteStats(STATS_FILE);
  if (current?.totalUsers === totalUsers) {
    console.log(`누적 사용자 수 그대로: ${totalUsers}`);
    return;
  }
  fs.writeFileSync(STATS_FILE, `${JSON.stringify({ totalUsers }, null, 2)}\n`);
  console.log(`누적 사용자 수 갱신: ${current?.totalUsers ?? "없음"} → ${totalUsers}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
