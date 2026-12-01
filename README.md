# Animal Messenger

대한민국 야생동물이 편지를 전달하는 모바일 지도 시연 프로젝트입니다. Mapbox 지도에서 동물과 이동 경로를 살펴보고, 배달 상세 시트, 편지함, 동물 도감, My Circle을 열 수 있습니다. FastAPI는 가상 배달을 계산하고 상태를 저장합니다. 편지 제목과 본문, 친구 목록은 브라우저에 저장되며 실제 사용자 간 송수신은 지원하지 않습니다.

## 설치

Node.js 22.12 이상과 Python 3.11 이상을 준비합니다. 아래 명령은 이 README가 있는 프로젝트 루트에서 실행합니다.

```sh
npm --prefix frontend ci
python -m pip install -r backend/requirements.txt
```

## 환경변수

`.env.example`을 같은 폴더에 `.env`로 복사해 필요한 항목을 입력합니다. 이미 `.env`가 있으면 기존 파일을 사용합니다.

| 변수 | 사용처 |
| --- | --- |
| `MAPBOX_ACCESS_TOKEN` | Mapbox 화면에 사용하는 `pk.`로 시작하는 공개 토큰입니다. 배포 시 서비스 주소와 필요한 권한으로 제한합니다. |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps 비교 화면의 브라우저 키입니다. HTTP 리퍼러와 Maps JavaScript API 제한을 설정합니다. |
| `VITE_GOOGLE_MAP_ID` | Google Maps 비교 화면의 지도 ID입니다. |
| `FIREBASE_PROJECT_ID` | 선택 사항입니다. Firestore 배달 저장에 사용하는 프로젝트 ID입니다. |
| `GOOGLE_APPLICATION_CREDENTIALS` | 선택 사항입니다. 프로젝트 바깥에 보관한 Firebase 서비스 계정 JSON의 경로입니다. |

Mapbox의 `sk.` 비밀 토큰은 서버용입니다. 이 프로젝트에서는 사용하지 않으며, 브라우저 코드와 빌드에 전달하는 환경변수에 넣지 않습니다. Mapbox 실행 설정은 `pk.`로 시작하는 값만 프런트엔드에 전달합니다. `VITE_` 값은 브라우저에서 확인할 수 있으므로 공개 가능한 설정만 넣습니다.

Firebase 두 항목을 비워 두면 배달 기록은 로컬 SQLite에 저장됩니다.

## 실행

첫 번째 터미널에서 배달 서버를 실행합니다.

```sh
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8001
```

두 번째 터미널에서 Mapbox 앱을 실행합니다.

```sh
node frontend/node_modules/vite/bin/vite.js --config mapbox-test/vite.config.mjs
```

[Mapbox 앱 열기](http://localhost:5176/mapbox-test/). 지도 시연은 프런트엔드만으로 실행할 수 있으며, 가상 발송과 배달 상태 조회에는 두 서버가 필요합니다.

다른 지도 구현은 `low-poly/`와 `google-fixed/`에 있습니다. React 기반 Google Maps 비교 화면은 `npm --prefix frontend run dev`로 실행합니다.

## 공개 저장소에 올리기 전

공개할 범위는 이 프로젝트 폴더입니다. 여러 실습을 함께 관리하는 상위 Git 저장소를 그대로 공개하면 다른 프로젝트까지 포함됩니다. 별도 저장소에는 이 폴더의 공개용 파일만 포함하고, 커밋 전에 `git status --short`와 `git ls-files --cached`로 범위를 확인합니다.

`.env`, 서비스 계정 JSON, 로컬 데이터베이스와 생성된 빌드 결과물은 제외합니다. `.gitignore`는 이미 추적 중인 파일과 과거 커밋은 제거하지 않으므로 별도로 확인합니다. 공개 전 사진과 지도 에셋의 재배포 권한도 확인합니다.
