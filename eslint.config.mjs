// eslint-config-next 16부터는 flat config를 직접 내보낸다. FlatCompat가 필요 없다.
import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";

const eslintConfig = defineConfig([
  ...next,
  {
    rules: {
      "react/no-unescaped-entities": "off",
      "@next/next/no-page-custom-font": "off",
      // 정적 export라 "N일 전"·NEW·테마처럼 브라우저에서만 아는 값은 마운트 뒤
      // effect에서 setState로 넣는다. 첫 렌더를 서버 HTML과 맞추려는 의도된 패턴이다.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "worker/.wrangler/**",
    "worker/worker-configuration.d.ts",
  ]),
]);

export default eslintConfig;
