# 고정형 Google Maps 비교본

프로젝트 루트에서 다음 명령으로 실행합니다.

`node frontend/node_modules/vite/bin/vite.js --config google-fixed/vite.config.mjs`

주소는 http://localhost:5175/google-fixed/ 입니다. 자체 지도는 http://localhost:5174/ 에서 비교할 수 있습니다.

루트 .env의 VITE_GOOGLE_MAPS_API_KEY를 사용합니다. 브라우저 키이므로 localhost:5175 및 실제 배포 주소에 웹사이트 제한을 설정합니다. 관리자 키는 사용하지 않습니다.

이번 비교본은 Google Maps의 코드 기반 스타일을 사용합니다. Map ID를 통한 Cloud 스타일과 혼합하지 않습니다. 도로·관심 장소·대중교통·기본 라벨을 숨기고 민트 육지·하늘색 바다를 적용했습니다. 주요 도시명과 동물·곡선은 Google OverlayView 투영 좌표 위에 표시합니다. 자체 지도 시연의 배달 시간, 진행률, 상세 패널을 재사용하며 실제 편지 발송 앱은 Mail에서 연결합니다.

지도는 페이지당 한 번 생성합니다. 화면 크기가 바뀔 때 같은 인스턴스에 전국 범위를 다시 맞춥니다. 드래그·휠·핀치·더블클릭·키보드 확대를 비활성화했습니다. 로고와 저작권 표시를 가리지 않도록 내비게이션 하단 여백을 두었습니다.

2026-12-01 공식 글로벌 종량제 표 기준 Dynamic Maps 월 10,000회 무료, 이후 월 100,000회 구간까지 1,000회당 7달러입니다. 예시 20,000회는 (20,000-10,000)/1,000×7=70달러입니다. 세금·환율·계약별 할인은 별도입니다.

https://developers.google.com/maps/billing-and-pricing/pricing
https://developers.google.com/maps/documentation/javascript/interaction
https://developers.google.com/maps/documentation/javascript/style-reference

브라우저에서 345px·390px 폭 구도, 제주 표시, 드래그 및 더블클릭 구도 잠금, 동물 상세 열기·닫기, 로고 및 저작권 표시를 확인했습니다. 지도 스크립트와 지도 컨테이너는 각각 하나였습니다. 핀치 제스처는 설정으로 차단했으며 실제 터치 기기로 시험하지 않았습니다. 실제 편지 발송과 Firebase 송수신은 이번 비교본 검증 범위에 포함되지 않습니다.
