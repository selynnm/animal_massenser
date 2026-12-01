import { fixedMap } from './fixed-map.js'
import { createMailbox } from './mailbox.js'
import { createCollections } from './collections.js'
const countries = 'assets/korea.geojson'
async function drawMap() {
  const svg = d3.select('#map')
  const { projection, viewport, focus } = await fixedMap(svg)
  const routeLayer = viewport.append('g')
  const animalLayer = viewport.append('g')
  let selected = null
  const deliveries = [
    { name: '다람쥐', image: 'chipmunk-hd.png', start: [126.978, 37.5665], end: [129.0756, 35.1796], bend: [.79, .18], duration: 110000 },
    { name: '삵', image: 'leopardcat-hd.png', start: [127.3845, 36.3504], end: [126.8526, 35.1595], bend: [.9, .18], duration: 145000 },
  ].map(({ name, image, start, end, bend, duration }, index) => {
    const [fromX, fromY] = projection(start)
    const [toX, toY] = projection(end)
    const controlX = fromX + (toX - fromX) * bend[0]
    const controlY = fromY + (toY - fromY) * bend[1]
    const route = 'M' + fromX + ',' + fromY + ' Q' + controlX + ',' + controlY + ' ' + toX + ',' + toY
    const remaining = routeLayer.append('path').attr('class', 'route route-remaining').attr('d', route).attr('stroke', index ? '#f28aff' : '#dbff38').attr('opacity', .45)
    const endpoints = routeLayer.selectAll(null).data([[fromX, fromY, 14], [toX, toY, 29]]).join('g')
      .attr('transform', ([x, y]) => 'translate(' + x + ',' + y + ')')
    endpoints.append('g').attr('class', 'endpoint-ripples')
      .selectAll('circle').data(([, , radius]) => [0, 1.3].map(delay => ({ delay, radius }))).join('circle')
      .attr('class', 'endpoint-ripple').attr('r', ({ radius }) => radius)
      .attr('stroke', index ? '#f28aff' : '#dbff38')
      .style('animation-delay', ({ delay }) => delay + 's')
    routeLayer.selectAll(null).data([start, end]).enter().append('circle').attr('cx', p => projection(p)[0]).attr('cy', p => projection(p)[1]).attr('r', 2.8).attr('fill', index ? '#f28aff' : '#dbff38').attr('stroke', '#fff').attr('stroke-width', .8).attr('vector-effect', 'non-scaling-stroke')
    const travelled = routeLayer.append('path').attr('class', 'route route-travelled').attr('d', route).attr('stroke', index ? '#f28aff' : '#dbff38')
    const animal = animalLayer.append('g').attr('class', 'animal-marker').attr('data-animal', name)
    animal.append('image').attr('href', '../low-poly/assets/' + image).attr('width', 75).attr('height', 59)
      .attr('x', -37.5).attr('y', -44).attr('aria-label', name)
    const delivery = { animal, travelled, remaining, image, name, start, end, duration, index, progress: 0,
      species: index ? 'leopardcat' : 'chipmunk', length: travelled.node().getTotalLength() }
    animal.attr('tabindex', 0).attr('role', 'button').attr('aria-label', 'View ' + (index ? 'Leopard cat' : 'Chipmunk') + ' delivery')
      .on('click', () => openDelivery(delivery))
      .on('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDelivery(delivery) } })
    return delivery
  })

  function paint(elapsed) {
    deliveries.forEach(delivery => {
      const { animal, travelled, remaining, length, duration } = delivery
      const progress = Math.min(elapsed / duration, 1)
      delivery.progress = progress
      const distance = length * progress
      const { x, y } = travelled.node().getPointAtLength(distance)
      delivery.position = projection.invert([x, y])
      remaining.attr('visibility', progress < 1 ? 'visible' : 'hidden')
      travelled.attr('stroke-dasharray', progress === 1 ? null : distance + ' ' + length)
        .attr('visibility', progress > 0 ? 'visible' : 'hidden')
      animal.attr('transform', 'translate(' + x + ',' + y + ')')
    })
    if (selected) updateDelivery(selected)
    if (animalsOpen) collections.refreshAnimals()
  }

  const sheet = document.getElementById('sheet')
  const shade = document.getElementById('shade')
  const content = document.getElementById('sheet-content')
  const mailbox = createMailbox(content)
  const handle = document.getElementById('handle')
  let animalsOpen = false
  const collections = createCollections(content, mailbox, deliveries, (position, city) => {
    if (!position) return
    closeSheet()
    focus(position, city)
  }, index => {
    document.querySelector('[data-tab=Mail]').click()
    mailbox.composeFor(index)
  })
  function expandSheet(expanded) {
    sheet.classList.toggle('sheet-expanded', expanded)
    handle.setAttribute('aria-pressed', String(expanded))
  }
  function showSheet() {
    sheet.hidden = false
    shade.hidden = false
    sheet.scrollTop = 0
  }
  function closeSheet() {
    document.querySelector('[data-tab][aria-current]')?.removeAttribute('aria-current')
    document.querySelector('[data-tab=Map]').setAttribute('aria-current', 'page')
    selected = null
    animalsOpen = false
    expandSheet(false)
    sheet.classList.remove('delivery-sheet', 'mailbox-sheet')
    sheet.hidden = true
    shade.hidden = true
    deliveries.forEach(d => d.travelled.attr('stroke-width', null).attr('stroke', d.index ? '#f28aff' : '#dbff38'))
  }
  function openDelivery(delivery) {
    sheet.setAttribute('aria-label', 'Delivery details')
    selected = delivery
    deliveries.forEach(d => d.travelled.attr('stroke-width', d === delivery ? 2.5 : null).attr('stroke', d === delivery ? '#dcff26' : d.index ? '#f28aff' : '#dbff38'))
    renderDelivery(delivery)
    showSheet()
    document.getElementById('close').focus()
  }
  function renderDelivery(delivery) {
    const animalName = delivery.index ? 'Leopard cat' : 'Chipmunk'
    const from = delivery.index ? 'Daejeon' : 'Seoul'
    const to = delivery.index ? 'Gwangju' : 'Busan'
    sheet.classList.add('delivery-sheet')
    content.innerHTML = `
      <p class="delivery-heading" data-delivery-heading></p>
      <div class="delivery-animal">
        <img src="../low-poly/assets/${delivery.image}" alt="${animalName}">
        <div><h2>${animalName}</h2><p>Your little messenger</p>
          <p class="delivery-status" data-delivery-status></p></div>
      </div>
      <div class="delivery-route">
        <div><span>From</span><strong>${from}</strong></div>
        <div class="delivery-track" aria-hidden="true"><i></i></div>
        <div><span>To</span><strong>${to}</strong></div>
      </div>
      <dl class="delivery-metrics">
        <div><dt data-delivery-arrival-label></dt><dd data-delivery-arrival></dd></div>
        <div><dt>Progress</dt><dd data-delivery-progress></dd></div>
      </dl>
      <button class="delivery-letter" type="button">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></svg>
        Open mailbox
      </button>`
    content.querySelector('.delivery-letter').onclick = () => document.querySelector('[data-tab=Mail]').click()
    updateDelivery(delivery)
  }

  function updateDelivery({ duration, progress }) {
    const remaining = Math.ceil(duration * (1 - progress) / 1000)
    const minutes = Math.floor(remaining / 60)
    const complete = progress >= 1
    const values = {
      heading: complete ? 'Delivery complete' : 'Delivery in progress',
      status: complete ? 'Delivered' : 'On the way',
      'arrival-label': complete ? 'Arrival' : 'Estimated arrival',
      arrival: complete ? 'Arrived' : [minutes && minutes + 'm', remaining % 60 + 's'].filter(Boolean).join(' '),
      progress: Math.floor(progress * 100) + '%',
    }
    for (const [field, value] of Object.entries(values)) {
      const element = content.querySelector('[data-delivery-' + field + ']')
      if (element.textContent !== value) element.textContent = value
    }
    content.querySelector('.delivery-track').style.setProperty('--delivery-progress', progress * 100 + '%')
  }
  document.getElementById('close').onclick = closeSheet
  shade.onclick = closeSheet
  handle.onclick = () => expandSheet(!sheet.classList.contains('sheet-expanded'))
  let dragStart
  let dragged = false
  handle.addEventListener('pointerdown', event => {
    dragStart = event.clientY
    dragged = false
    handle.setPointerCapture(event.pointerId)
  })
  handle.addEventListener('pointerup', event => {
    const delta = event.clientY - dragStart
    if (!sheet.classList.contains('mailbox-sheet') || Math.abs(delta) < 30) return
    dragged = true
    if (delta < 0) expandSheet(true)
    else if (sheet.classList.contains('sheet-expanded')) expandSheet(false)
    else closeSheet()
  })
  handle.addEventListener('click', event => {
    if (!dragged || event.detail === 0) return
    dragged = false
    event.stopImmediatePropagation()
  }, true)
  let touchStart = 0
  sheet.addEventListener('touchstart', event => { touchStart = event.touches[0].clientY }, { passive: true })
  sheet.addEventListener('touchend', event => {
    if (sheet.classList.contains('delivery-sheet') && sheet.scrollTop === 0 && event.changedTouches[0].clientY - touchStart > 65) closeSheet()
  })
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSheet() })
  document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => {
    closeSheet()
    document.querySelector('[data-tab][aria-current]').removeAttribute('aria-current')
    button.setAttribute('aria-current', 'page')
    const tab = button.dataset.tab
    if (tab === 'Map') return
    sheet.classList.add('mailbox-sheet')
    sheet.setAttribute('aria-label', tab === 'Mail' ? 'Mailbox' : tab)
    if (tab === 'Animals') {
      animalsOpen = true
      collections.animals()
    } else if (tab === 'Mail') {
      mailbox.open()
    } else {
      collections.friends()
    }
    showSheet()
  })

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


  if (new URLSearchParams(location.search).has('preview')) paint(50000)
  else replay()
}

drawMap().catch(() => {
  const error = document.getElementById('error')
  error.textContent = 'Unable to load the map.'
  error.hidden = false
})

