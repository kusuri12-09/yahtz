# yahtzee

Vue 3 + TypeScript + Vite로 만든 요트다이스 게임입니다. 화면에는 아이콘과 숫자만 사용합니다.

## 실행

Node.js 22.12 이상을 사용합니다.

```sh
npm ci
npm run dev
```

표시된 로컬 주소(기본 `http://127.0.0.1:5173`)에서 실행합니다. 소스의 `index.html`을 파일로 직접 여는 방식은 사용하지 않습니다.

```sh
npm run build       # 타입 검사 후 dist/ 생성
npm run preview     # 빌드 결과 로컬 확인
npm test            # 게임 규칙과 상태 전이 테스트
npm run test:e2e    # 실제 브라우저에서 드래그·게임 진행 검증
```

브라우저 테스트는 Windows에 Edge가 있으면 사용합니다. 그 외 환경에서는 `npx playwright install chromium`으로 테스트 브라우저를 준비합니다. 배포 시 `dist/`를 정적 호스팅에 올립니다.

## 구조

```text
shared/game.ts                 족보 계산, 게임 상태·타입, 순수 상태 전이
src/App.vue                    화면 조합과 사용자 행동 연결
src/components/                주사위 보드, 점수판, 아이콘
src/composables/useGame.ts     반응형 게임 상태, 저장·복원, 테마
src/composables/useDiceDrag.ts 포인터 드래그와 드롭 판정
src/simulation/               프레임별 주사위 이동·회전·충돌 연출
src/style.css                 기존 게임 디자인과 반응형 스타일
public/favicon.svg            파비콘
tests/unit/                   규칙·배치대·저장 호환 테스트
tests/e2e/                    브라우저 회귀 테스트
```

게임 상태와 화면 상태, 프레임별 시뮬레이션 상태를 분리합니다. Vue가 컴포넌트 DOM을 관리하며, 시뮬레이션은 주사위의 transform만 갱신합니다. 이전 버전의 `yacht-game`, `yacht-best`, `yacht-dark` 저장 키와 게임 데이터를 호환합니다. 저장 데이터는 브라우저의 출처(origin)별로 분리되므로 기존 `file://` 데이터가 새 `http://` 주소로 자동 이동하지는 않습니다.

현재 범위는 싱글플레이 프론트엔드 전환입니다. 온라인 방·인증·게임 서버는 아직 포함하지 않습니다. 온라인화 시 `shared/game.ts`의 규칙과 상태 전이를 서버에서도 재사용하고, 프론트엔드는 서버가 확정한 상태를 표시하도록 연결할 수 있습니다.
