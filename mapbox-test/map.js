import { fixedMap } from './fixed-map.js'
import { createMailbox } from './mailbox.js'
import { createCollections } from './collections.js'

import { animalImages, speciesByName } from './directory.js'
const place = code => ({ seoul: '서울', daejeon: '대전', busan: '부산' })[code] || code
const when = value => value ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(new Date(value * 1000)) : '미정'
const stateLabel = mail => ({
  prepare: '출발 준비', animal: mail.resting ? mail.animal + '가 쉬고 있어요' : '배송 중',
  transfer: '인계 중', stranded: '편지가 떨어졌어요', delivered: '도착 완료',
  discarded: '보관 기간 종료', failed: '배송 중단',
})[mail.state] || '배송 중'

async function json(url, options) {
  const savedRole = localStorage.getItem('animal-demo-role') || 'seoul'
  const role = savedRole === 'seoul2' || savedRole === 'busan' ? 'seoul' : savedRole
  if (role !== savedRole) localStorage.setItem('animal-demo-role', role)
  const response = await fetch(url, { credentials: 'same-origin', ...options,
    headers: { 'X-Demo-Role': role, ...(options?.headers || {}) } })
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '요청을 처리하지 못했습니다.')
  return data
}

async function drawMap() {
  const svg = d3.select('#map')
  const { projection, viewport, focus, showWorld } = await fixedMap(svg)
  const routeLayer = viewport.append('g')
  const endpointLayer = viewport.append('g').attr('class', 'route-endpoints').attr('aria-hidden', 'true')
  const animalLayer = viewport.append('g')
  const sheet = document.getElementById('sheet')
  const shade = document.getElementById('shade')
  const content = document.getElementById('sheet-content')
  const handle = document.getElementById('handle')
  const mailbox = createMailbox(content, json, refresh)
  let deliveries = []
  let selectedId = null
  let showingReassignment = false
  let showingDiary = false
  let isDemo = false
  let currentTab = 'Map'
  const collections = createCollections(content, json, mailbox, deliveries, (position, city) => {
    if (position) { closeSheet(); focus(position, city) }
  }, index => {
    document.querySelector('[data-tab=Mail]').click()
    mailbox.composeFor(index)
  })

  function showSheet() {
    sheet.hidden = false
    shade.hidden = false
    sheet.scrollTop = 0
  }
  function closeSheet() {
    selectedId = null
    showingReassignment = false
    showingDiary = false
    currentTab = 'Map'
    document.querySelector('[data-tab][aria-current]')?.removeAttribute('aria-current')
    document.querySelector('[data-tab=Map]').setAttribute('aria-current', 'page')
    sheet.classList.remove('delivery-sheet', 'mailbox-sheet', 'sheet-expanded')
    sheet.hidden = true
    shade.hidden = true
  }
  function routePath(points) {
    const parts = []
    let segment = []
    for (const point of points) {
      if (segment.length && Math.abs(point[0] - segment.at(-1)[0]) > 180) {
        if (segment.length > 1) parts.push(segment)
        segment = []
      }
      segment.push(point)
    }
    if (segment.length > 1) parts.push(segment)
    return parts.map(part => d3.line().x(point => projection(point)[0]).y(point => projection(point)[1])(part)).join(' ')
  }
  function paint() {
    routeLayer.selectAll('*').remove()
    animalLayer.selectAll('*').remove()
    const endpoints = []
    for (const [index, mail] of deliveries.entries()) {
      if (mail.state === 'discarded') continue
      const color = index % 2 ? 'var(--route-pink)' : 'var(--route-lime)'
      if (mail.state !== 'delivered' && mail.originPosition) {
        endpoints.push({ id: mail.id + '-origin', point: mail.originPosition, color, destination: false })
      }
      if (mail.targetPosition) {
        endpoints.push({ id: mail.id + '-target', point: mail.targetPosition, color, destination: true })
      }
      const paths = [...(mail.walked || []).map(item => item.path), ...(mail.remaining || [])]
      for (const path of paths) {
        if (!Array.isArray(path) || path.length < 2) continue
        routeLayer.append('path').attr('class', 'route route-remaining').attr('d', routePath(path))
          .attr('stroke', color).attr('opacity', .7)
      }
      const point = projection(mail.position)
      if (!point) continue
      const marker = animalLayer.append('g').attr('class', 'animal-marker')
        .attr('transform', 'translate(' + point[0] + ',' + point[1] + ')')
        .attr('role', 'button').attr('tabindex', 0)
        .attr('aria-label', mail.state === 'stranded' ? '떨어진 편지 열기' : mail.animal + ' 배송 보기')
      if (mail.state === 'stranded') {
        const icon = marker.append('g').attr('class', 'dropped-letter')
        icon.append('circle').attr('r', 24).attr('fill', '#fff').attr('stroke', color).attr('stroke-width', 3)
        icon.append('path').attr('d', 'M-13 -8 H13 V9 H-13 Z M-13 -8 L0 2 L13 -8')
          .attr('fill', 'none').attr('stroke', '#172236').attr('stroke-width', 2.3)
      } else if (mail.state !== 'delivered') {
        const image = animalImages[mail.animal] || animalImages.까치
        marker.append('image').attr('href', image).attr('x', -37.5).attr('y', -44)
          .attr('width', 75).attr('height', 59)
      } else {
        marker.append('circle').attr('r', 8).attr('fill', color).attr('stroke', '#fff').attr('stroke-width', 2)
      }
      marker.on('click', () => openDelivery(mail.id))
        .on('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openDelivery(mail.id) } })
    }
    endpointLayer.selectAll('g.route-endpoint')
      .data(endpoints, endpoint => endpoint.id)
      .join(enter => {
        const groups = enter.append('g').attr('class', 'route-endpoint')
        const symbols = groups.append('g').attr('class', 'endpoint-symbol')
        symbols.append('circle').attr('class', 'endpoint-dot').attr('r', 5)
        symbols.filter(endpoint => endpoint.destination)
          .selectAll('circle.endpoint-ripple').data([0, 1.3]).join('circle')
          .attr('class', 'endpoint-ripple').attr('r', 31)
          .style('animation-delay', delay => delay + 's')
        return groups
      })
      .attr('transform', endpoint => 'translate(' + projection(endpoint.point).join(',') + ')')
      .style('color', endpoint => endpoint.color)

    if (selectedId && !showingReassignment && !showingDiary) {
      const selected = deliveries.find(mail => mail.id === selectedId)
      if (selected && currentTab === 'Map') renderDelivery(selected)
    }
  }
  async function refresh() {
    try {
      const next = await json('/api/letters')
      deliveries.splice(0, deliveries.length, ...next.map(mail => ({
        ...mail, species: speciesByName[mail.animal],
      })))
      if (deliveries.some(mail => mail.virtual) && !window.animalWorldShown) {
        showWorld()
        window.animalWorldShown = true
      }
      paint()
      if (currentTab === 'Mail') mailbox.refreshIfList()
      if (currentTab === 'Animals') collections.refreshAnimals()
      document.getElementById('error').hidden = true
    } catch (error) {
      const notice = document.getElementById('error')
      notice.textContent = error.message
      notice.hidden = false
    }
  }
  function openDelivery(id) {
    selectedId = id
    showingReassignment = false
    showingDiary = false
    currentTab = 'Map'
    const mail = deliveries.find(item => item.id === id)
    if (!mail) return
    sheet.classList.add('delivery-sheet')
    renderDelivery(mail)
    showSheet()
  }
  function renderDelivery(mail) {
    const stranded = mail.state === 'stranded'
    const image = animalImages[mail.animal] || animalImages.까치
    const percent = Math.max(0, Math.min(100, Math.round((mail.progress || 0) * 100)))
    content.innerHTML = `<p class="delivery-heading">${stranded ? '편지가 지도에 떨어져 있어요' : '편지의 여행'}</p>
      <div class="delivery-animal"><img src="${image}" alt=""><div>
        <h2></h2><p>애니멀 메신저</p><p class="delivery-status"></p></div></div>
      <div class="delivery-route"><div><span>출발</span><strong data-origin></strong></div>
        <div class="delivery-track" aria-hidden="true"><i></i></div>
        <div><span>도착</span><strong data-target></strong></div></div>
      <dl class="delivery-metrics"><div><dt>도착 예정</dt><dd data-eta></dd></div>
        <div><dt>상태</dt><dd data-state></dd></div></dl>
      <div class="delivery-actions"></div>`
    content.querySelector('h2').textContent = mail.animal
    content.querySelector('.delivery-status').textContent = stateLabel(mail)
    content.querySelector('[data-origin]').textContent = mail.origin_label || place(mail.origin)
    content.querySelector('[data-target]').textContent = mail.target_label || place(mail.target)
    content.querySelector('[data-eta]').textContent = stranded ? '재배정 후 계산' : when(mail.eta)
    content.querySelector('[data-state]').textContent = stateLabel(mail)
    if (mail.virtual) {
      const note = document.createElement('p')
      note.className = 'mailbox-intro'
      note.textContent = '해외·해상 구간의 경로와 시간은 가상 시뮬레이션입니다.'
      content.querySelector('.delivery-metrics').after(note)
    }
    content.querySelector('.delivery-track').style.setProperty('--delivery-progress', percent + '%')
    const actions = content.querySelector('.delivery-actions')
    if (stranded) {
      const explanation = document.createElement('p')
      explanation.className = 'mailbox-intro'
      explanation.textContent = mail.animal + '에게 사고가 나서 편지를 떨어뜨렸습니다. 다른 동물에게 맡기겠습니까?'
      actions.append(explanation)
      const button = document.createElement('button')
      button.className = 'mailbox-write'
      button.textContent = '다른 동물에게 맡기기'
      button.onclick = () => showReassignment(mail)
      actions.append(button)
      const retention = document.createElement('p')
      retention.className = 'mailbox-intro'
      retention.textContent = '자동 재배정 없이 사고 시점부터 30일간 보관합니다.'
      actions.append(retention)
    } else if (isDemo && ['animal', 'prepare', 'transfer'].includes(mail.state)) {
      const demo = document.createElement('button')
      demo.className = 'mailbox-secondary demo-accident'
      demo.type = 'button'
      demo.textContent = '사고 시연'
      demo.onclick = async () => {
        demo.disabled = true
        try {
          await json('/api/letters/' + encodeURIComponent(mail.id) + '/demo-accident', { method: 'POST' })
          await refresh()
        } catch (error) {
          demo.textContent = error.message
          demo.disabled = false
        }
      }
      actions.append(demo)
    }
    const diary = document.createElement('button')
    diary.className = 'delivery-letter'
    diary.textContent = '배달 일지 보기'
    diary.onclick = () => {
      showingDiary = true
      actions.replaceChildren()
      for (const event of mail.events || []) {
        const row = document.createElement('p')
        row.className = 'mailbox-intro'
        row.textContent = when(event.time) + ' · ' + event.label
        actions.append(row)
      }
    }
    actions.append(diary)
  }
  async function showReassignment(mail) {
    showingReassignment = true
    const actions = content.querySelector('.delivery-actions')
    actions.replaceChildren()
    const heading = document.createElement('h3')
    heading.textContent = '다음 동물 선택'
    actions.append(heading)
    try {
      const animals = await json('/api/animals/availability')
      for (const animal of animals) {
        const button = document.createElement('button')
        button.className = 'mailbox-secondary animal-option'
        button.type = 'button'
        const old = animal.name === mail.animal
        const busy = animal.available_at && animal.available_at > Date.now() / 1000
        button.disabled = old || busy
        button.textContent = animal.name + (old ? ' · 사고 동물' : busy ? ' · ' + when(animal.available_at) + '부터 가능' : ' · 지금 가능')
        button.onclick = async () => {
          button.disabled = true
          try {
            await json('/api/letters/' + encodeURIComponent(mail.id) + '/reassign', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ species: animal.id }),
            })
            showingReassignment = false
            await refresh()
          } catch (error) { content.querySelector('[role=alert]').textContent = error.message }
        }
        actions.append(button)
      }
      const error = document.createElement('p')
      error.setAttribute('role', 'alert')
      actions.append(error)
    } catch (error) {
      const message = document.createElement('p')
      message.setAttribute('role', 'alert')
      message.textContent = error.message
      actions.append(message)
    }
  }
  document.getElementById('close').onclick = closeSheet
  shade.onclick = closeSheet
  handle.onclick = () => sheet.classList.toggle('sheet-expanded')
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSheet() })
  document.querySelectorAll('[data-tab]').forEach(button => button.onclick = () => {
    closeSheet()
    document.querySelector('[data-tab][aria-current]')?.removeAttribute('aria-current')
    button.setAttribute('aria-current', 'page')
    currentTab = button.dataset.tab
    if (currentTab === 'Map') return
    sheet.classList.add('mailbox-sheet')
    sheet.setAttribute('aria-label', currentTab)
    if (currentTab === 'Mail') mailbox.open()
    else if (currentTab === 'Animals') collections.animals()
    else collections.friends()
    showSheet()
  })
  isDemo = (await json('/api/config')).mode === 'sqlite'
  await refresh()
  setInterval(refresh, 5000)
}

drawMap().catch(error => {
  const notice = document.getElementById('error')
  notice.textContent = error.message
  notice.hidden = false
})
