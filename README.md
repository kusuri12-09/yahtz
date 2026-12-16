# yahtzee

Vue 3 + TypeScript + Vite 프론트엔드와 Node.js + Colyseus 서버로 만든 요트다이스 게임입니다. 싱글플레이와 2~8인 온라인 방을 지원합니다. 닉네임 외의 기본 UI는 아이콘과 숫자로 표시합니다.

## 자동 배포

`.github/workflows/deploy.yml`은 `main` 푸시 또는 GitHub Actions의 수동 실행으로 동작합니다. 의존성 설치, 단위 테스트, 타입 검사, 빌드, Worker 배포를 순서대로 실행하고 운영 서버와 최신 프론트엔드 파일을 확인합니다. 배포 작업은 동시에 실행하지 않습니다.

저장소 Actions 변수 `CLOUDFLARE_ACCOUNT_ID`와 Actions Secret `CLOUDFLARE_API_TOKEN`이 필요합니다. API 토큰은 Cloudflare의 `Edit Cloudflare Workers` 템플릿으로 해당 계정에 한정해 발급하고 GitHub 저장소의 Settings → Secrets and variables → Actions에 등록합니다. 토큰을 코드나 커밋에 넣지 않습니다. 인증 정보가 없으면 배포를 중단하고 필요한 설정을 안내합니다.

## 로컬 실행

Node.js 22.12 이상을 사용합니다.

```sh
npm ci
npm run dev
```

웹(기본 5173)과 게임 서버(기본 2567)를 함께 실행합니다. `http://localhost:5173`에서 접속합니다. 같은 네트워크의 다른 기기는 호스트 PC의 IP로 접속하고 해당 포트 접근이 허용되어 있어야 합니다. 소스의 `index.html`을 파일로 직접 여는 방식은 사용하지 않습니다.

```sh
npm run build       # 타입 검사 후 dist/ 생성
npm run preview     # 웹 빌드 결과 로컬 확인
npm start           # 게임 서버와 빌드된 웹을 같은 출처로 서비스
npm test            # 규칙·상태 전이·온라인 방 테스트
npm run test:e2e    # 실제 브라우저에서 싱글플레이·8인 게임 검증
```

브라우저 테스트는 Windows의 Chrome 또는 Edge를 사용합니다. 설치되어 있지 않으면 `npx playwright install chromium`으로 준비합니다. 테스트가 웹과 게임 서버를 시작하며 기존 로컬 서버가 있으면 재사용합니다.

## 온라인 게임

1. 상단 사람 아이콘으로 입장 창을 엽니다.
2. 닉네임을 입력하고 `+` 아이콘으로 방을 만듭니다. 비어 있으면 서버가 정해진 목록에서 무작위로 정합니다.
3. 다른 플레이어는 6자리 코드를 입력하거나 초대 링크를 열어 입장합니다. 링크는 자동 입장하지 않고 닉네임을 수정할 수 있는 입장 창을 엽니다.
4. 체크 아이콘으로 준비하고, 두 명 이상 모두 준비되면 방장이 재생 아이콘으로 시작합니다.
5. 현재 차례만 조작할 수 있습니다. 다른 플레이어도 굴리기 애니메이션과 같은 결과, 배치대, 점수를 볼 수 있습니다. 참가자 카드를 누르면 해당 점수판을 확인합니다.
6. 전원이 열두 족보를 채우면 순위를 표시합니다. 방장의 다시 시작 아이콘으로 재경기 대기 상태로 돌아갑니다.

설정과 입장 창의 기본 닉네임은 이 브라우저의 localStorage에 저장됩니다. 계정이나 닉네임 데이터베이스는 없습니다. 참가자의 닉네임은 방의 메모리 상태에만 공유됩니다. 재접속 정보는 탭별 sessionStorage에 저장하며 새로고침 또는 일시적인 연결 끊김 후 60초 이내 복구할 수 있습니다. 명시적인 방 나가기는 즉시 이탈·기권 처리합니다.

턴 제한은 기본 90초이며 대기방의 방장이 60·90·120·180·300초로 변경할 수 있습니다. 시간을 넘기면 첫 번째 미사용 족보에 현재 주사위 점수를 자동 기록합니다. 아직 굴리지 않았다면 서버가 한 번 굴린 뒤 기록합니다. 연결이 끊긴 현재 참가자에게 최소 60초의 복귀 시간을 주며, 유예가 끝나면 기권 처리합니다. 연결 중인 다른 참가자에게 방장을 이전합니다. 기권자가 아닌 참가자 한 명만 남으면 게임을 종료합니다.

## Special Rule

방 설정에서 켜고 등장 확률(항상·30%·50%·70%)을 선택합니다. 참가자 모두가 한 차례씩 진행하는 라운드마다 서버가 공통 룰 하나를 추첨합니다. 상단 반짝임 아이콘의 목록에는 제공된 제목과 설명 원문을 표시합니다. 진행 중인 룰과 담당자는 게임 상단에 표시합니다.

- 고정 주사위는 서버와 화면 모두에서 잠급니다. 확률 업은 참가자별로 선택된 1~5개 주사위의 6면 중 정확히 3면을 대상 숫자로 구성하며, 결과를 고정하지 않습니다.
- 대리 굴리기는 정규 페이즈를 소비하며 배치대를 보존합니다. 미사용 시 추가 굴리기에서 배치대를 포함해 선택한 주사위를 보드로 내려 굴립니다. 함께 굴리기는 첫 페이즈의 5개를 담당자에게 배분합니다.
- 빌려오기 결과는 별도 이벤트입니다. 선택을 확정할 때만 자신의 주사위에 반영하고 배치대에 올리며 정규 굴리기 횟수는 소비하지 않습니다.
- 요트 100점·나머지 1점, 축복의 0.5배 올림, 업다운의 엄격한 대소 비교를 서버에서 계산합니다. 올인은 라운드별 최종 주사위 합으로 비교해 해당 라운드에서 획득한 점수만 정산하고, 동점자는 1/n씩 나눕니다. 족보 사용 여부는 보존하고 점수 이동은 별도 조정액으로 관리합니다.
- 이벤트 담당자의 대기 제한은 30초이며 응답하지 않으면 서버가 자동 진행합니다. 상태·역할·부분 결과·정산액은 방 스냅샷에 포함돼 재접속과 워커 복구 후에도 유지됩니다.

규칙·원문·점수 계산은 `shared/specialRules.ts`, 이벤트 진행은 `server/specialRound.ts`, 화면은 `SpecialRulePanel.vue`와 `RulesCatalog.vue`에서 관리합니다. `tests/unit/special.test.ts`는 9개 룰의 권한과 정산을 검증합니다. `tests/e2e/special.spec.ts`는 Workers용 프론트엔드에서 결정적인 서버 모델로 룰별 UI를 검증하고, `special-live.spec.ts`는 실제 방 연결을 검증합니다.

## 배포

```sh
npm ci
npm run build
npm start
```

기본 `http://localhost:2567`에서 웹과 WebSocket을 함께 서비스합니다. `PORT`, `HOST`로 리스닝 주소를 설정합니다. 별도 프론트엔드 호스팅에서는 빌드 시 `VITE_SERVER_URL=https://게임서버주소`를 설정합니다. 공개 서비스는 HTTPS/WSS를 제공하는 리버스 프록시 또는 WebSocket 지원 호스팅에 배포해야 합니다. 로컬 주소 자체는 인터넷 공개 주소가 아닙니다.

## 구조

```text
shared/game.ts                   족보 계산, 공통 게임 상태와 순수 상태 전이
shared/protocol.ts               메시지·방 스냅샷 타입과 런타임 검증
src/App.vue                      싱글·온라인 화면과 사용자 행동 연결
src/components/                  주사위 보드, 점수판, 아이콘
src/composables/useGame.ts        싱글플레이 상태, 저장·복원, 테마
src/composables/useOnlineGame.ts  방 연결·명령·상태 수신·재접속
src/composables/useProfile.ts     브라우저 기본 닉네임
src/composables/useDiceDrag.ts    포인터 드래그와 드롭 판정
src/simulation/                  프레임별 이동·회전·충돌 연출
server/index.ts                  HTTP·WebSocket과 정적 파일 서비스
server/rooms/YahtzeeRoom.ts       방 코드, 인원 제한, 연결·메시지 처리
server/match.ts                  서버가 결정하는 턴·주사위·점수·순위
public/favicon.svg               파비콘
src/style.css                    게임 디자인과 반응형 스타일
tests/unit/                      규칙, 배치대, 저장 호환, 온라인 상태 전이
tests/e2e/                       브라우저와 8인 온라인 회귀 테스트
```

Vue가 컴포넌트 DOM을 관리하고 시뮬레이션은 주사위 transform만 갱신합니다. 기존 싱글플레이의 저장 키와 데이터 형식은 호환합니다. 브라우저 저장소는 출처(origin)별로 분리되므로 `file://`의 데이터가 `http://`로 자동 이전되지는 않습니다.

온라인에서는 서버가 난수를 생성하고 현재 차례·굴리기 횟수·족보·턴 ID·굴리기 ID를 검사합니다. 요청 ID로 중복 처리를 막고 입력 빈도를 제한합니다. TypeScript 타입뿐 아니라 Zod로 수신값의 실제 형태와 범위를 검사합니다. 8명의 작은 턴제 상태는 Colyseus Schema의 JSON 스냅샷 필드로 동기화하며 클라이언트는 검증된 스냅샷을 Vue 상태로 변환합니다.

모두 같은 결과를 향한 애니메이션을 재생하지만 물리 경로의 픽셀 단위 일치까지 보장하지 않습니다. 드래그는 내려놓은 정규화 좌표만 공유합니다. 턴과 애니메이션 종료는 서버 시각을 기준으로 관리합니다.

현재는 단일 서버 프로세스와 메모리 기반 방입니다. 서버 재시작 시 진행 중인 방이 사라집니다. 계정·영구 전적·다중 서버 간 방 복구는 포함하지 않습니다.

## Cloudflare Workers 배포

`yahtzee` Worker가 빌드된 Vue 화면과 실시간 방을 함께 제공합니다. Workers 배포에서는 Colyseus의 상시 Node.js 서버 대신 Durable Objects가 방별 상태와 WebSocket 연결을 관리합니다. 게임 규칙, 8명 제한, 호스트 수동 시작과 UI는 공통 모듈을 재사용합니다. `npm run dev`는 기존 Node.js/Colyseus 개발 환경을 유지합니다.

```sh
npm run deploy        # 타입 검사 → Workers용 웹 빌드 → yahtzee 배포
npm run build:worker  # VITE_TRANSPORT=workers로 웹 빌드
npm run dev:worker    # Wrangler 로컬 런타임, 기본 8787
npm run test:worker   # Workers 로컬 환경에서 8인·초대·재접속 검증
```

배포된 사이트 검증은 `PLAYWRIGHT_BASE_URL`을 해당 HTTPS 주소로 설정한 뒤 `npm run test:worker`를 실행합니다. 환경변수가 있으면 로컬 서버를 띄우지 않고 해당 사이트만 검증합니다.

- `wrangler.jsonc`: Worker 이름, 정적 파일, SQLite Durable Object 바인딩과 마이그레이션
- `worker/index.ts`: 방 생성, 6자리 코드, WebSocket·세션·재접속, 알람 기반 턴 제한
- `src/network/workersRoom.ts`: Workers 연결·자동 재접속 어댑터
- `tsconfig.worker.json`: Workers 런타임을 별도로 타입 검사

닉네임 기본값은 계속 브라우저에만 저장합니다. 방에 공유되는 닉네임과 게임 상태는 활성 방의 임시 상태로 Durable Objects에 저장되며, 계정이나 영구 전적 DB는 만들지 않습니다. 방 상태와 중복 요청 기록을 저장해 하이버네이션 후 복원하고, 재접속 유예는 60초입니다. 참가자와 연결이 모두 없어진 방은 약 10분 후 삭제합니다. 토큰은 WebSocket 첫 메시지로 전달하며 URL에 넣지 않습니다.

## 방 채팅과 마스코트 이모티콘

온라인 방에 입장하면 우측 하단의 **방 채팅**에서 텍스트와 이모티콘 8종을 보낼 수 있습니다. 로비·게임 중·결과 화면에서 같은 방 참가자끼리 사용하며, 이모티콘은 채팅 기록과 플레이어 옆 3초 반응으로 표시됩니다. 모바일에서도 접이식 패널로 열 수 있습니다.

- 텍스트는 공백 제거 후 1~200자, 이모티콘은 제공된 8종 ID만 허용합니다.
- 텍스트·이모티콘을 합쳐 참가자당 5초에 5회로 제한합니다. 작성자와 시각은 서버가 정합니다.
- 최근 100개를 보관하고 재접속 시 복원합니다. 기록 복원은 지난 반응을 다시 재생하지 않습니다.
- Colyseus는 방 메모리, Workers는 Durable Object 저장소에 기록을 보관합니다. 방이 사라지면 기록도 사라집니다.
- `shared/chat.ts`: 검증, 허용 이모티콘 목록, 제한·중복 처리·기록
- `src/components/ChatPanel.vue`: 채팅 패널과 선택창
- `public/emojis/`: 확정된 마스코트 투명 PNG 8종

채팅 브라우저 검증:

```sh
npx playwright test tests/e2e/chat.spec.ts
npm run build:worker
npx playwright test tests/e2e/chat.spec.ts --config playwright.worker.config.ts
```
