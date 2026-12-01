// 속도는 백엔드 시뮬레이션의 기본값이다.
export const species = [
  ['chipmunk', 'Siberian chipmunk', '다람쥐', 8, '../low-poly/assets/chipmunk-hd.png'],
  ['leopardcat', 'Korean leopard cat', '삵', 14, '../low-poly/assets/leopardcat-hd.png'],
  ['magpie', 'Magpie', '까치', 34, '../images/magpie.png'],
  ['raccoon', 'Raccoon dog', '너구리', 11, '../images/raccoon.png'],
  ['waterdeer', 'Water deer', '고라니', 7, '../images/waterdeer.png'],
  ['otter', 'Otter', '수달', 9, '../images/otter.png'],
  ['hare', 'Hare', '멧토끼', 12, '../images/hare.png'],
  ['blackbear', 'Asian black bear', '반달가슴곰', 8, '../images/blackbear.png'],
  ['badger', 'Asian badger', '오소리', 6, '../images/badger.png'],
  ['redfox', 'Red fox', '붉은여우', 13, '../images/redfox.png'],
]

export const speciesByName = Object.fromEntries(species.map(([id, , korean]) => [korean, id]))
export const animalImages = Object.fromEntries(species.map(([, , korean, , photo]) => [korean, photo]))

// 기존 초안에 저장된 숫자 인덱스를 유지한다.
export const friends = [
  ['바람콩', 'Busan', '부산', [129.0756, 35.1796], '../images/magpie.jpg'],
  ['섬별', 'Jeju', '제주', [126.5312, 33.4996], '../images/otter.jpg'],
  ['달호두', 'Jeonju', '전주', [127.148, 35.8242], '../images/chipmunk.jpg'],
  ['Forest Finch', 'Jeonju', '전주', [127.148, 35.8242], '../images/waterdeer.jpg'],
  ['River Reed', 'Busan', '부산', [129.0756, 35.1796], '../images/raccoon.jpg'],
]
