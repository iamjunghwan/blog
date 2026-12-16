# 누적 사용자 수

- 스펙: [2026-12-16-total-users-design.md](../superpowers/specs/2026-12-16-total-users-design.md)
- 계획: [2026-12-16-total-users.md](../superpowers/plans/2026-12-16-total-users.md)
- 브랜치: `main` (태스크마다 커밋)

## 배경

실시간 접속자 수를 만든 뒤 "지금까지 다녀간 사람 수"도 보고 싶었다.
Worker의 요청 수는 하루 단위로 초기화되고 봇도 섞인다. 이미 쌓고 있는 GA4의 `totalUsers`를 쓰기로 했다.
사이트는 완전 정적이라 런타임에 GA4를 부르지 않는다. 하루에 한 번 값을 파일로 받아 빌드에 넣는다.

## 결정

| 항목 | 결정 |
|---|---|
| 값 | GA4 Data API `runReport`, 지표 `totalUsers`, 기간 `2015-08-14`~`today` (GA4가 허용하는 가장 이른 날) |
| 위치·형식 | 푸터에 `👥 12,345`. 스크린리더와 `title`에는 "지금까지 다녀간 사람 12,345명" / "12,345 visitors so far" |
| 갱신 | GitHub Actions 매일 03:00 KST (`cron "0 18 * * *"`) + 수동 실행 |
| 저장 | `content/stats.json` `{ "totalUsers": n }`. 값이 바뀔 때만 커밋해서 Pages 배포가 돈다 |
| 인증 | 서비스 계정 JSON 키를 GitHub Secret `GA4_SA_KEY`에. 라이브러리 없이 `node:crypto`로 JWT(RS256)를 서명해 토큰을 받는다 |
| 파일이 없을 때 | 푸터에 숫자를 그리지 않는다. 형식이 틀리면 경고만 하고 빌드는 계속한다 |

## 한 일

| 커밋 | 내용 |
|---|---|
| `0981786` | `app/lib/analytics/serviceAccount.ts`: 키 해석, JWT 서명, 토큰 발급 (테스트 10개) |
| `35bbaff` | `app/lib/analytics/totalUsers.ts`: `runReport` 요청·응답 해석, 숫자 형식 (테스트 8개) |
| `4faeed5` | `repository.ts`의 `siteStats()`, `scripts/stats.ts`(`pnpm stats`), `.github/workflows/stats.yml` |
| `5734600` | 푸터 표시, ko/en 문구, 폰트 서브셋 재생성(녀·👥) |
| `4a4ae72` | 리뷰 반영: 숫자 형식을 한 번만 만든다, 워크플로 푸시 전에 `git pull --rebase` |

구현은 태스크마다 서브에이전트가 하고, 태스크마다 리뷰를 받았다.

## 확인

- `pnpm test` 268개 통과
- `tsc --noEmit` 통과, `pnpm lint` 오류 0 (기존 경고 6)
- `pnpm stats`: 키가 없으면 "GA4_SA_KEY 환경변수가 없습니다", 키가 틀리면 "…client_email·private_key가 없습니다"로 종료 코드 1
- 임시 `stats.json`으로 `pnpm build` 성공, 푸터에 숫자가 나온다. 임시 파일은 지웠다
- 실제 GA4 호출은 아직 안 했다. Secret 등록과 GA4 권한이 끝나야 한다

## 남은 설정

1. GA4 속성 액세스 관리에 서비스 계정 이메일을 "뷰어"로 추가
   - "이메일이 구글 계정과 일치하지 않음"이 떴다. 알림 메일 체크를 끄고, 잠시 뒤 다시 하거나 계정 수준에서 추가해 본다
2. GitHub Secret `GA4_SA_KEY`에 JSON 키 전체를 넣는다. 키 파일은 저장소에 두지 않는다
3. main을 푸시한 뒤 Actions에서 `stats`를 수동 실행해 `content/stats.json`을 만든다
4. 봇 커밋으로 Cloudflare Pages 배포가 도는지, 푸터에 `👥 N`이 나오는지 본다

## 남겨 둔 것

리뷰에서 나왔지만 고치지 않은 것.

- 토큰·GA4 실패 시 응답 본문을 그대로 로그에 남긴다. Actions 로그는 저장소 관리자만 보고, 오류 본문에 비밀 값은 없다
- 응답 `rows[0]`을 느슨하게 캐스트한다. 형식이 틀리면 `parseTotalUsers`가 던진다
- main에 브랜치 보호를 걸면 봇 푸시가 막힌다
- 저장소에 60일 동안 활동이 없으면 GitHub가 cron을 멈춘다. 봇 커밋도 활동으로 치는지는 확인하지 않았다. 멈추면 Actions에서 다시 켠다
