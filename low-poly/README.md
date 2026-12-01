# 다각형 지도 시안

이 폴더에서 `python -m http.server 5174 --bind 127.0.0.1`을 실행하고 http://localhost:5174/ 를 엽니다.

국내 지형은 [Natural Earth Admin 0 Countries 1:10m v5.1.2](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_10m_admin_0_countries.geojson)의 대한민국 영역을 추출해 단순화했습니다. [Natural Earth 이용 조건](https://www.naturalearthdata.com/about/terms-of-use/)에 따라 공개 도메인입니다. 해안선과 작은 섬은 축척과 단순화 수준에 따라 달라집니다. 폴리곤 색은 디자인 시안으로, 실제 산림 분포에서 얻은 값은 아닙니다.

D3와 글꼴은 로컬 파일로 불러옵니다. 각 라이선스는 assets 폴더에 있습니다. 동물 사진은 기존 프로젝트에서 제공된 다람쥐 투명 PNG를 사용했습니다. 공개 배포 전 사진의 이용 조건을 확인해야 합니다.

서울에서 부산까지의 이동은 시각 확인용으로 준비한 좌표와 곡선을 사용합니다. 실제 편지함·배달 상태·Firebase 연동은 디자인 확인 이후 진행합니다.

현재 표시 지도는 사용자 제공 JPG를 추적한 user-korea-map.svg입니다. 원본 JPG는 그대로 보관되어 있으며 URL에 &original=1을 붙이면 같은 화면에서 비교할 수 있습니다. 32색 추적으로 해안선과 색면을 보존하되 압축 흔적을 줄였습니다. 흐릿한 경계와 미세한 색상 변화에는 차이가 있습니다. 확대 확인 캡처는 output/map-vector-zoom.jpg에 있습니다.
