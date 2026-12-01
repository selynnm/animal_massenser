# Animal Messenger

클론 저장소의 Mapbox 모바일 화면과 동물 이미지를 기준으로 하는 편지 배송 시뮬레이션입니다. FastAPI가 배송 경로·일정·사고·편지를 저장하고, 지도는 서버가 계산한 상태를 표시합니다.

## 실행

Node.js 22.12+, Python 3.11+가 필요합니다. 프로젝트 루트에서:

```sh
npm --prefix frontend ci
python -m pip install -r backend/requirements.txt
cp .env.example .env
```

`.env`의 `MAPBOX_ACCESS_TOKEN` 또는 기존 `MAPBOX_API`에 `pk.`로 시작하는 공개 토큰을 입력합니다. 전국 읍·면·동의 자동차 경로에는 `KAKAO_REST_API_KEY`가 필요합니다. 키가 없으면 서울·대전·부산 간 시연 직선 경로만 제공합니다. 이 경로는 실제 도로 경로가 아닙니다.

```sh
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8001
node frontend/node_modules/vite/bin/vite.js --config mapbox-test/vite.config.mjs
```

[Mapbox 모바일 화면](http://localhost:5176/mapbox-test/)을 엽니다. `google-fixed/`, `low-poly/`, `frontend/`는 비교용 기존 화면입니다.

## 현재 기능

- 6종 가상 운반 동물, 서버 시각 기반 배송 위치·휴식·도착 예정, 사고 확률 발송 건당 15%
- 사고 시 지도 편지 마커, 발신자의 동물 재배정, 미배정 편지 30일 보관 후 본문 폐기
- 전체·보낸 편지·받은 편지, 상세 본문·답장, 이름·동을 입력하는 시연 수신자 추가와 로컬 역할 전환
- 전국 법정동 목록 5,067건과 카카오 자동차 경로 연동 코드

직접 추가한 수신자는 같은 브라우저의 시연 세션에서만 편지를 볼 수 있습니다. 정식 로그인, 친구 승인, 두 기기 왕복, 푸시 알림은 후속 단계입니다. 지도 위치는 실시간 GPS가 아닌 시뮬레이션입니다. 법정동 **첫 진입**을 정확히 판정하려면 공식 경계 도형과 코드 대조가 추가로 필요하며, 현재의 좌표 조회는 마지막 진입 지점 부근의 추정치입니다. 같은 동 배송은 서로 다른 출발·도착 장소를 받아 도착 장소에서 완료합니다. 자세한 기준은 [기획서.md](./기획서.md)에 있습니다.

키와 로컬 DB는 `.gitignore`로 제외합니다. 동물·지도 이미지의 외부 재배포 권한은 공개 전에 확인해야 합니다.
