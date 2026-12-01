# Mapbox 연결 비교본

루트 .env의 MAPBOX_ACCESS_TOKEN을 읽습니다. 브라우저에 사용하는 공개 토큰(pk.)만 전달하며, 다른 환경변수와 비밀 토큰은 전달하지 않습니다.

프로젝트 루트에서 다음 명령으로 실행합니다.

`node frontend/node_modules/vite/bin/vite.js --config mapbox-test/vite.config.mjs`

Mail 메뉴에서 편지함이 열립니다. 편지 작성과 보관 상태는 이 브라우저에 저장됩니다. 가상 발송과 배달 상태 조회를 사용하려면 별도 터미널에서 `backend` 폴더로 이동한 후 `python -m uvicorn main:app --host 127.0.0.1 --port 8001`을 실행합니다.

기본 Standard 스타일 연결 시험 주소는 http://localhost:5176/mapbox-test/?preview=1 입니다.
연결 확인 이후 추가한 팔레트 비교 주소는 http://localhost:5176/mapbox-test/?preview=1&custom=1 입니다.
실시간 시연은 preview 매개변수를 제거합니다.

기존 low-poly 및 google-fixed 폴더를 보존했습니다. 동물 이동 시간, 시연 진행률, 하단 메뉴, 상세 패널은 Google 비교본에서 재사용했습니다. Mail은 기존 5173 앱으로 연결합니다. 이 비교본은 실제 사용자 발송 데이터와 아직 통합되지 않았습니다.

기본 스타일의 로딩 완료 이벤트, 대한민국·제주 표시, 단일 지도 캔버스, 드래그·더블클릭 잠금과 상세 패널을 브라우저에서 확인했습니다. 터치 회전·핀치는 interactive:false로 차단하며 실제 터치 기기 시험은 진행하지 않았습니다.

https://docs.mapbox.com/mapbox-gl-js/example/simple-map/

다크 테마와 라이트 테마의 색상·숨김 규칙은 map-themes.js에서 관리합니다. 기본 주소는 세부 레이어 접근이 가능한 light-v11에 코드 색상을 적용합니다. 우측 상단 Light / Dark 버튼은 같은 지도 인스턴스에 paint 속성만 적용합니다. 선택은 브라우저에 저장합니다. Standard 기본 스타일은 ?basic=1에서 보존합니다.

브라우저에서 실제 시연 중 테마 전환 전후 진행률이 11.21%에서 12.66%로 이어지는 것을 확인했고, 지도 캔버스는 하나였습니다. 이번 요청의 새 레퍼런스 이미지는 전달되지 않아 텍스트의 블랙·차콜 기준을 적용했습니다. 기존 Mail 링크는 별도 발송 앱으로 연결하며 실제 Firebase 송수신은 이번 테마 테스트 범위에 포함되지 않습니다.
