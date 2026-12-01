const countries = 'assets/korea.geojson'
const cities = [
  ['서울', 126.978, 37.5665, 7, -5], ['인천', 126.7052, 37.4563, -7, 9],
  ['춘천', 127.7298, 37.8813], ['강릉', 128.8761, 37.7519],
  ['청주', 127.489, 36.6424, -7, -3], ['대전', 127.3845, 36.3504, -7, 7],
  ['전주', 127.148, 35.8242, -7, 1], ['대구', 128.6014, 35.8714, 7, -5],
  ['포항', 129.3435, 36.019, 7, -3], ['울산', 129.3114, 35.5384, 7, 0],
  ['부산', 129.0756, 35.1796, 7, 4], ['광주', 126.8526, 35.1595, -7, 1],
  ['여수', 127.6622, 34.7604, 7, 4], ['제주', 126.5312, 33.4996],
]
const palette = ['#EFF2D9', '#D4F4D9', '#c5efd6', '#B5EBD2', '#abe7cb', '#96DDBD']

function simplifyRing(ring, tolerance) {
  const points = ring.slice(0, -1)
  const first = points[0]
  let opposite = 1
  for (let i = 2; i < points.length; i++) {
    if (Math.hypot(points[i][0] - first[0], points[i][1] - first[1]) >
        Math.hypot(points[opposite][0] - first[0], points[opposite][1] - first[1])) opposite = i
  }
  function reduce(chain) {
    if (chain.length < 3) return chain
    const [x, y] = chain[0]
    const [endX, endY] = chain.at(-1)
    const dx = endX - x, dy = endY - y
    let worst = tolerance, split = -1
    for (let i = 1; i < chain.length - 1; i++) {
      const [px, py] = chain[i]
      const t = Math.max(0, Math.min(1, ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy || 1)))
      const distance = Math.hypot(px - x - t * dx, py - y - t * dy)
      if (distance > worst) { worst = distance; split = i }
    }
    if (split < 0) return [chain[0], chain.at(-1)]
    return [...reduce(chain.slice(0, split + 1)).slice(0, -1), ...reduce(chain.slice(split))]
  }
  const reduced = [...reduce(points.slice(0, opposite + 1)).slice(0, -1), ...reduce([...points.slice(opposite), first])]
  return reduced.length >= 4 ? reduced : ring
}

function displayLand(korea, projection) {
  return korea.geometry.coordinates.flatMap(polygon => {
    const rings = polygon.map(ring => ring.map(projection))
    if (Math.abs(d3.polygonArea(rings[0])) < 11) return []
    const [x, y] = d3.polygonCentroid(rings[0])
    const tolerance = x < 178 || y > 450 ? 1.8 : 1.2
    return [rings.map(ring => polygonPath(simplifyRing(ring, tolerance))).join('')]
  }).join('')
}

function polygonPath(points) {
  return 'M' + points.join('L') + 'Z'
}

function tiles() {
  const seeds = []
  for (let y = -80, row = 0; y < 780; y += 22, row++) {
    for (let x = -80, column = 0; x < 470; x += 22, column++) {
      seeds.push([x + ((row * 13 + column * 7) % 23), y + ((row * 19 + column * 11) % 21)])
    }
  }
  return [...d3.Delaunay.from(seeds).trianglePolygons()].map(cell => cell.slice(0, -1))
}


async function drawMap() {
  const svg = d3.select('#map')
  // 제공된 그림의 서울·부산·제주 기준점에 좌표를 맞춘다.
  const anchors = [
    [126.978, 37.5665, 340, 310],
    [129.0756, 35.1796, 670, 830],
    [126.5312, 33.4996, 255, 1170],
  ]
  function projection([longitude, latitude]) {
    const [a, b, c] = anchors
    const denominator = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    const first = ((b[1] - c[1]) * (longitude - c[0]) + (c[0] - b[0]) * (latitude - c[1])) / denominator
    const second = ((c[1] - a[1]) * (longitude - c[0]) + (a[0] - c[0]) * (latitude - c[1])) / denominator
    const third = 1 - first - second
    return [-50 + (first * a[2] + second * b[2] + third * c[2]) * 490 / 884,
      (first * a[3] + second * b[3] + third * c[3]) * 710 / 1280]
  }
  const viewport = svg.append('g').attr('class', 'map-viewport')
  viewport.append('image').attr('href', new URLSearchParams(location.search).has('original') ? 'assets/user-korea-map.jpg' : 'assets/user-korea-map.svg')
    .attr('class', 'map-artwork').attr('x', -50).attr('y', 0).attr('width', 490).attr('height', 710)
    .attr('preserveAspectRatio', 'none').attr('aria-label', 'User-created Korea map')
  const routeLayer = viewport.append('g')
  const animalLayer = viewport.append('g')
  let selected = null
  const sentAt = Date.now()
  const deliveries = [
    { name: '다람쥐', image: 'chipmunk-hd.png', start: [126.978, 37.5665], end: [129.0756, 35.1796], bend: [.79, .18], duration: 110000 },
    { name: '삵', image: 'leopardcat-hd.png', start: [127.3845, 36.3504], end: [126.8526, 35.1595], bend: [.9, .18], duration: 145000 },
  ].map(({ name, image, start, end, bend, duration }, index) => {
    const [fromX, fromY] = projection(start)
    const [toX, toY] = projection(end)
    const controlX = fromX + (toX - fromX) * bend[0]
    const controlY = fromY + (toY - fromY) * bend[1]
    const route = 'M' + fromX + ',' + fromY + ' Q' + controlX + ',' + controlY + ' ' + toX + ',' + toY
    routeLayer.append('path').attr('class', 'route').attr('d', route).attr('stroke', index ? '#f28aff' : '#dbff38').attr('opacity', .85)
    routeLayer.selectAll(null).data([start, end]).enter().append('circle').attr('cx', p => projection(p)[0]).attr('cy', p => projection(p)[1]).attr('r', 4).attr('fill', index ? '#f28aff' : '#dbff38').attr('stroke', '#fff').attr('stroke-width', 1.5)
    const travelled = routeLayer.append('path').attr('class', 'route route-travelled').attr('d', route).attr('stroke', index ? '#f28aff' : '#dbff38')
    const animal = animalLayer.append('g').attr('class', 'animal-marker').attr('data-animal', name)
    animal.append('image').attr('href', 'assets/' + image).attr('width', 75).attr('height', 59)
      .attr('x', -37.5).attr('y', -44).attr('aria-label', name)
    const delivery = { animal, travelled, image, name, start, end, duration, index, progress: 0, length: travelled.node().getTotalLength() }
    animal.attr('tabindex', 0).attr('role', 'button').attr('aria-label', 'View ' + (index ? 'Leopard cat' : 'Chipmunk') + ' delivery')
      .on('click', () => openDelivery(delivery))
      .on('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDelivery(delivery) } })
    return delivery
  })

  // 도시명은 동물보다 위에 그리고, 사진과 겹칠 때만 옆으로 옮긴다.
  const labels = viewport.append('g').selectAll('g').data(cities).join('g')
    .attr('transform', city => 'translate(' + projection([city[1], city[2]]) + ')')
  labels.append('circle').attr('class', 'city-dot').attr('r', 1.8)
  const captions = labels.append('text').attr('class', 'city').text(city => city[0])
  const cityPositions = cities.map(city => projection([city[1], city[2]]))

  function paint(elapsed) {
    const positions = deliveries.map(delivery => {
      const { animal, travelled, length, duration } = delivery
      const progress = Math.min(elapsed / duration, 1)
      delivery.progress = progress
      const distance = length * progress
      const { x, y } = travelled.node().getPointAtLength(distance)
      travelled.attr('stroke-dasharray', progress === 1 ? null : distance + ' ' + length)
        .attr('visibility', progress > 0 ? 'visible' : 'hidden')
      animal.attr('transform', 'translate(' + x + ',' + y + ')')
      return [x, y]
    })
    const placements = cities.map((city, index) => {
      const [x, y] = cityPositions[index]
      const offset = city[3] ?? 6
      const width = city[0].length * 9
      const candidates = [[offset, city[4] ?? 3], [7, 17], [-7, 17], [13, -13], [-13, -13], [10, 26], [-10, 26]]
      function overlap([dx, dy]) {
        const left = x + dx - (dx < 0 ? width : 0)
        const top = y + dy - 8
        return positions.reduce((total, [mx, my]) => total
          + Math.max(0, Math.min(left + width, mx + 37) - Math.max(left, mx - 37))
            * Math.max(0, Math.min(top + 10, my + 12) - Math.max(top, my - 47)), 0)
      }
      return candidates.reduce((best, candidate) => overlap(candidate) < overlap(best) ? candidate : best)
    })
    if (selected) renderDelivery(selected)
    captions.attr('x', (_, i) => placements[i][0]).attr('y', (_, i) => placements[i][1])
      .attr('text-anchor', (_, i) => placements[i][0] < 0 ? 'end' : 'start')
  }

  const sheet = document.getElementById('sheet')
  const shade = document.getElementById('shade')
  const content = document.getElementById('sheet-content')
  const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Seoul' })
  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Seoul' })
  function showSheet() { sheet.hidden = false; shade.hidden = false }
  function closeSheet() {
    selected = null
    sheet.hidden = true
    shade.hidden = true
    deliveries.forEach(d => d.travelled.attr('stroke-width', null).attr('stroke', d.index ? '#f28aff' : '#dbff38'))
  }
  function openDelivery(delivery) {
    selected = delivery
    deliveries.forEach(d => d.travelled.attr('stroke-width', d === delivery ? 2.5 : null).attr('stroke', d === delivery ? '#dcff26' : d.index ? '#f28aff' : '#dbff38'))
    renderDelivery(delivery)
    showSheet()
    document.getElementById('close').focus()
  }
  function renderDelivery(delivery) {
    const { index, duration, progress, image } = delivery
    const from = index ? 'Daejeon' : 'Seoul', to = index ? 'Gwangju' : 'Busan'
    const arrival = sentAt + duration
    const remaining = Math.max(0, Math.ceil(duration * (1 - progress) / 1000))
    const distance = d3.geoDistance(delivery.start, delivery.end) * 6371
    content.innerHTML = '<img class="sheet-animal" src="assets/' + image + '" alt="' + (index ? 'Korean leopard cat' : 'Siberian chipmunk') + '">' +
      '<p class="sender">Forest Finch 028</p><h2>' + (progress >= 1 ? 'Delivered' : 'On the Way to You') + '</h2><p class="recipient">River Reed 014</p>' +
      '<div class="summary">' + remaining + ' s &nbsp; ' + distance.toFixed(1) + ' km</div>' +
      '<div class="info"><div class="cities"><span>' + from + '</span><span>' + to + '</span></div><progress max="100" value="' + progress * 100 + '"></progress><div class="percent">' + Math.floor(progress * 100) + '%</div></div>' +
      '<div class="info dates"><div><p>Departed</p><time>' + dateFormat.format(sentAt) + '</time><strong>' + timeFormat.format(sentAt) + '</strong></div>' +
      '<div><p>Estimated Arrival</p><time>' + dateFormat.format(arrival) + '</time><strong>' + timeFormat.format(arrival) + '</strong></div></div>'
  }
  document.getElementById('close').onclick = closeSheet
  shade.onclick = closeSheet
  let touchStart = 0
  sheet.addEventListener('touchstart', event => { touchStart = event.touches[0].clientY }, { passive: true })
  sheet.addEventListener('touchend', event => { if (sheet.scrollTop === 0 && event.changedTouches[0].clientY - touchStart > 65) closeSheet() })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSheet() })
  document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => {
    closeSheet()
    const tab = button.dataset.tab
    if (tab === 'Map') return
    if (tab === 'Animals') {
      content.innerHTML = '<h2>Animals</h2>'
      deliveries.forEach(d => {
        const row = document.createElement('button')
        row.className = 'list-button'
        row.textContent = d.index ? 'Korean leopard cat' : 'Siberian chipmunk'
        row.onclick = () => openDelivery(d)
        content.append(row)
      })
    } else if (tab === 'Mail') {
      content.innerHTML = '<h2>Mail</h2><a class="link" href="http://localhost:5173/">Open mailbox & compose a letter</a>'
    } else {
      content.innerHTML = '<h2>Friends</h2><p class="sender">Forest Finch · Seoul</p><p class="recipient">River Reed · Busan</p>'
    }
    showSheet()
  })
  document.getElementById('theme').onclick = () => document.body.classList.toggle('night')
  let frame
  const longest = Math.max(...deliveries.map(delivery => delivery.duration))
  function replay() {
    cancelAnimationFrame(frame)
    const start = performance.now()

    function tick(now) {
      const elapsed = now - start
      paint(elapsed)
      if (elapsed < longest) frame = requestAnimationFrame(tick)
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) paint(longest)
    else {
      paint(0)
      frame = requestAnimationFrame(tick)
    }
  }


  const zoom = d3.zoom().scaleExtent([.7, 4]).extent([[0, 0], [390, 760]])
    .translateExtent([[-60, -55], [450, 815]])
    .on('zoom', event => viewport.attr('transform', event.transform))
  svg.call(zoom)
  d3.select('#plus').on('click', () => svg.call(zoom.scaleBy, 1.35))
  d3.select('#minus').on('click', () => svg.call(zoom.scaleBy, 1 / 1.35))
  d3.select('#reset').on('click', () => svg.call(zoom.transform, d3.zoomIdentity))

  if (new URLSearchParams(location.search).has('preview')) paint(50000)
  else replay()
}

drawMap().catch(() => {
  const error = document.getElementById('error')
  error.textContent = 'Unable to load the map.'
  error.hidden = false
})

