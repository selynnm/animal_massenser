import { speciesByName } from './directory.js'

const tabs = [['all', '전체'], ['sent', '보낸 편지'], ['received', '받은 편지']]
const date = value => new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul',
}).format(new Date(value * 1000))
const status = mail => ({
  prepare: '출발 준비', animal: mail.resting ? mail.animal + '가 쉬고 있어요' : '배송 중',
  transfer: '인계 중', stranded: '편지 낙하', delivered: '도착 완료', discarded: '폐기',
})[mail.state] || mail.state
const envelope = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></svg>'
const place = code => ({ seoul: '서울', daejeon: '대전', busan: '부산' })[code] || code

const recordingLetters = new Map([
  ['gimcheon', '경목님, 오늘 김천의 풍경은 어떤가요? 서울에서 안부를 보냅니다.'],
  ['daejeon', '승용님, 대전까지 이 편지가 잘 도착했으면 좋겠어요. 오늘도 좋은 하루 보내세요.'],
  ['jeju', '세린님, 서울에서 제주까지 안부를 보냅니다. 다음에 만나요.'],
  ['ansan', '서영님, 안산에서도 좋은 하루 보내고 계신가요? 서울에서 안부 전해요.'],
])
const recordingRoutes = new Set(['direct_badger', 'direct_blackbear', 'direct_chipmunk', 'direct_otter', 'direct_raccoon'])

export function createMailbox(content, json, onChanged, isDemo, isRecording) {
  let folder = 'all'
  let mails = []
  let me = null
  let inList = false
  const legacy = () => mails.map(mail => ({
    id: mail.id, folder: mail.sender === me?.id ? 'Sent' : 'Inbox',
    person: mail.sender === me?.id ? mail.receiver_name : mail.sender_name,
    title: mail.sender === me?.id ? mail.receiver_name + '에게 보낸 편지' : mail.sender_name + '에게 받은 편지',
    body: mail.body, date: new Date(mail.created * 1000).toISOString(),
    animal: speciesByName[mail.animal],
  }))
  async function load() {
    ;[me, mails] = await Promise.all([json('/api/me'), json('/api/letters')])
  }
  async function open() {
    inList = true
    content.innerHTML = `<h2>편지함</h2><p class="mailbox-intro">전체 0통</p>
      <button class="mailbox-write" type="button">✎ 편지 쓰기</button>
      <div class="mailbox-tabs" role="group" aria-label="편지함 필터"></div>
      <ul class="mailbox-rows"><li class="mailbox-empty">편지를 불러오는 중입니다.</li></ul>`
    content.querySelector('.mailbox-write').onclick = () => compose()
    try { await load(); renderList() }
    catch (error) { content.querySelector('.mailbox-rows').textContent = error.message }
  }
  function renderList() {
    if (!inList) return
    content.querySelector('.mailbox-intro').textContent = '전체 ' + mails.length + '통'
    const tabBar = content.querySelector('.mailbox-tabs')
    const rows = content.querySelector('.mailbox-rows')
    tabBar.replaceChildren()
    rows.replaceChildren()
    for (const [id, label] of tabs) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.setAttribute('aria-pressed', String(id === folder))
      button.onclick = () => { folder = id; renderList() }
      tabBar.append(button)
    }
    const shown = mails.filter(mail => folder === 'all' ||
      (folder === 'sent' ? mail.sender === me.id : mail.receiver === me.id))
    for (const mail of shown) {
      const sent = mail.sender === me.id
      const row = document.createElement('li')
      const button = document.createElement('button')
      button.className = 'mailbox-row'
      button.type = 'button'
      button.innerHTML = `<span class="mailbox-icon">${envelope}</span>
        <span class="mailbox-copy"><strong></strong><small></small><span></span></span>
        <span class="mailbox-meta"><time></time><small></small></span>`
      button.querySelector('strong').textContent = sent
        ? mail.receiver_name + '에게 보낸 편지' : mail.sender_name + '에게 받은 편지'
      button.querySelector('.mailbox-copy small').textContent = (mail.origin_label || place(mail.origin)) + ' → ' + (mail.target_label || place(mail.target)) + ' · ' + mail.animal
      button.querySelector('.mailbox-copy span').textContent = status(mail)
      button.querySelector('time').textContent = date(mail.created)
      button.querySelector('.mailbox-meta small').textContent = mail.state === 'stranded' ? '확인 필요' : ''
      button.onclick = () => read(mail)
      row.append(button)
      rows.append(row)
    }
    if (!rows.children.length) {
      const empty = document.createElement('li')
      empty.className = 'mailbox-empty'
      empty.textContent = '편지가 없습니다.'
      rows.append(empty)
    }
  }
  function refreshIfList() {
    if (!inList) return
    load().then(renderList).catch(() => {})
  }
  function read(mail, back = open) {
    inList = false
    const sent = mail.sender === me.id
    content.innerHTML = `<button class="mailbox-back">‹ 편지함</button><h2></h2>
      <p class="mailbox-intro"></p><p class="mailbox-body"></p>
      <div class="mailbox-read-actions"></div>`
    content.querySelector('.mailbox-back').onclick = back
    content.querySelector('h2').textContent = sent
      ? mail.receiver_name + '에게 보낸 편지' : mail.sender_name + '에게 받은 편지'
    content.querySelector('.mailbox-intro').textContent =
      (mail.origin_label || place(mail.origin)) + ' → ' + (mail.target_label || place(mail.target)) + ' · ' + status(mail) + ' · ' + date(mail.created)
    content.querySelector('.mailbox-body').textContent = mail.body || '편지가 폐기되었습니다.'
    const actions = content.querySelector('.mailbox-read-actions')
    if (!sent && mail.state === 'delivered') {
      const reply = document.createElement('button')
      reply.className = 'mailbox-write'
      reply.textContent = '답장 쓰기'
      reply.onclick = () => compose(undefined, mail.sender.split(':').pop(), mail.id)
      actions.append(reply)
    }
    if (sent && mail.state === 'stranded') {
      const note = document.createElement('p')
      note.className = 'mailbox-intro'
      note.textContent = '지도에서 떨어진 편지를 눌러 다른 동물을 선택해 주세요.'
      actions.append(note)
    }
    const diary = document.createElement('button')
    diary.className = 'mailbox-secondary'
    diary.textContent = '배달 일지'
    diary.onclick = () => {
      diary.remove()
      for (const event of mail.events || []) {
        const p = document.createElement('p')
        p.className = 'mailbox-intro'
        p.textContent = date(event.time) + ' · ' + event.label
        actions.append(p)
      }
    }
    actions.append(diary)
  }
  async function compose(_draft, friendIndex, parent) {
    inList = false
    content.innerHTML = `<button class="mailbox-back">‹ 편지함</button><h2>편지 쓰기</h2>
      <form class="mailbox-form">
        <label>받는 사람<select name="recipient" required></select></label>
        <div class="new-recipient region-form" hidden>
          <p class="mailbox-intro">이 브라우저에서 편지를 받을 시연 수신자를 추가합니다.</p>
          <label>이름<input name="recipientName" maxlength="30" placeholder="받는 사람 이름"></label>
          <label>지역 범위<select name="locationMode"><option value="korea">한국 읍·면·동</option><option value="global">해외 도시</option></select></label>
          <label>지역 검색<input name="regionQuery" type="search" placeholder="예: 역삼동"></label>
          <label>배송 지역<select name="recipientCity"></select></label>
          <small>해외 도시 데이터: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a></small>
          <button class="mailbox-secondary" type="button" data-add-recipient>수신자 추가</button>
        </div>
        <div class="same-region-places" hidden>
          <p class="mailbox-intro">같은 지역 배송은 서로 다른 출발·도착 장소를 선택해 주세요.</p>
          <label>출발 장소 검색<input name="originQuery" type="search" placeholder="장소 이름"></label>
          <button class="mailbox-secondary" type="button" data-search="origin">출발 장소 찾기</button>
          <label>출발 장소<select name="originPlace"></select></label>
          <label>도착 장소 검색<input name="targetQuery" type="search" placeholder="장소 이름"></label>
          <button class="mailbox-secondary" type="button" data-search="target">도착 장소 찾기</button>
          <label>도착 장소<select name="targetPlace"></select></label>
        </div>
        <label>배송 경로<select name="route" required></select></label>
        <label>편지 내용<textarea name="body" required rows="5" maxlength="1500"></textarea></label>
        ${isDemo ? '<label class="mailbox-quick-demo"><input type="checkbox" name="quickDemo"> 빠른 시연 (2500배속)</label>' : ''}
        <p class="mailbox-intro">배송 위치와 시간은 실제 동물 GPS가 아닌 시뮬레이션입니다.</p>
        <p class="mailbox-error" role="alert"></p>
        <button class="mailbox-write" type="submit">편지 보내기</button>
      </form>`
    content.querySelector('.mailbox-back').onclick = open
    const form = content.querySelector('form')
    const recipient = form.elements.recipient
    const route = form.elements.route
    const error = form.querySelector('[role=alert]')
    try {
      const [friends, me, regions] = await Promise.all([
        json('/api/friends'), json('/api/me'), json('/api/regions'),
      ])
      const names = new Map(regions.map(region => [region.code, region.full]))
      const recording = isDemo && isRecording && me.id.split(':').at(-1) === 'seoul' && !parent
      const recipients = recording
        ? [...recordingLetters.keys()].map(id => friends.find(friend => friend.id === id)).filter(Boolean)
        : friends
      for (const friend of recipients) {
        const option = document.createElement('option')
        option.value = friend.id
        option.textContent = friend.name + ' · ' + (friend.city_label || names.get(friend.city) || place(friend.city))
        recipient.append(option)
      }
      if (!recording) {
        const customOption = document.createElement('option')
        customOption.value = '__new__'
        customOption.textContent = '+ 원하는 사람 직접 추가'
        recipient.append(customOption)
      }
      if (friendIndex !== undefined) {
        const id = friends[Number(friendIndex)]?.id || friendIndex
        if (!recording || recipients.some(friend => friend.id === id)) recipient.value = id
      }
      let previousExample = ''
      function fillRecordingLetter() {
        if (!recording) return
        const body = form.elements.body
        const example = recordingLetters.get(recipient.value) || ''
        if (!body.value.trim() || body.value === previousExample) body.value = example
        previousExample = example
      }
      if (recording) form.elements.quickDemo.checked = true
      fillRecordingLetter()
      const samePlaces = content.querySelector('.same-region-places')
      const newRecipient = content.querySelector('.new-recipient')
      const regionQuery = form.elements.regionQuery
      const recipientCity = form.elements.recipientCity
      let citySearch = 0
      regionQuery.oninput = async () => {
        const search = ++citySearch
        recipientCity.replaceChildren()
        const term = regionQuery.value.trim()
        if (term.length < 2) return
        if (form.elements.locationMode.value === 'global') {
          try {
            const cities = await json('/api/global/cities?query=' + encodeURIComponent(term))
            if (search !== citySearch) return
            for (const city of cities) {
              const option = document.createElement('option')
              option.value = city.id
              option.textContent = city.name + ' · ' + city.country
              recipientCity.append(option)
            }
          } catch (failure) { error.textContent = failure.message }
          return
        }
        for (const region of regions.filter(item => item.full.includes(term)).slice(0, 40)) {
          const option = document.createElement('option')
          option.value = region.code
          option.textContent = region.full
          recipientCity.append(option)
        }
      }
      form.elements.locationMode.onchange = () => {
        regionQuery.value = ''
        regionQuery.placeholder = form.elements.locationMode.value === 'global' ? '예: Tokyo, Paris' : '예: 역삼동'
        recipientCity.replaceChildren()
      }
      form.querySelector('[data-add-recipient]').onclick = async () => {
        error.textContent = ''
        const name = form.elements.recipientName.value.trim()
        if (!name || !recipientCity.value) {
          error.textContent = '받는 사람 이름과 배송 지역을 선택해 주세요.'
          return
        }
        const button = form.querySelector('[data-add-recipient]')
        button.disabled = true
        try {
          const added = await json('/api/demo/recipients', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, city: recipientCity.value }),
          })
          friends.push(added)
          const option = document.createElement('option')
          option.value = added.id
          option.textContent = added.name + ' · ' + (added.city_label || names.get(added.city) || added.city)
          recipient.insertBefore(option, customOption)
          recipient.value = added.id
          newRecipient.hidden = true
          updatePlaces()
          await routeOptions()
        } catch (failure) { error.textContent = failure.message }
        finally { button.disabled = false }
      }
      const chosen = { origin: null, target: null }
      const sameRegion = () => !me.profile.city.startsWith('g') &&
        friends.find(friend => friend.id === recipient.value)?.city === me.profile.city
      function updatePlaces() {
        samePlaces.hidden = !sameRegion()
        chosen.origin = null
        chosen.target = null
        form.elements.originPlace.replaceChildren()
        form.elements.targetPlace.replaceChildren()
      }
      for (const side of ['origin', 'target']) {
        form.querySelector('[data-search=' + side + ']').onclick = async () => {
          error.textContent = ''
          try {
            const query = form.elements[side + 'Query'].value.trim()
            const results = await json('/api/places?code=' +
              encodeURIComponent(me.profile.city) + '&query=' + encodeURIComponent(query))
            const select = form.elements[side + 'Place']
            select.replaceChildren()
            for (const item of results) {
              const option = document.createElement('option')
              option.value = item.point.join(',')
              option.textContent = item.name + ' · ' + item.address
              select.append(option)
            }
            if (!results.length) throw new Error('검색된 장소가 없습니다.')
            chosen[side] = select.value
            select.onchange = () => { chosen[side] = select.value; routeOptions().catch(failure => { error.textContent = failure.message }) }
            await routeOptions()
          } catch (failure) { error.textContent = failure.message }
        }
      }
      let routeRequest = 0
      async function routeOptions() {
        const request = ++routeRequest
        route.replaceChildren()
        if (!recipient.value || recipient.value === '__new__') return
        if (sameRegion() && (!chosen.origin || !chosen.target)) {
          error.textContent = '출발·도착 장소를 각각 선택해 주세요.'
          return
        }
        const params = new URLSearchParams()
        if (sameRegion()) {
          params.set('origin_point', chosen.origin)
          params.set('target_point', chosen.target)
        }
        const selectedRecipient = recipient.value
        const result = await json('/api/routes/' + encodeURIComponent(selectedRecipient) +
          (params.size ? '?' + params.toString() : ''))
        if (request !== routeRequest || recipient.value !== selectedRecipient) return
        error.textContent = ''
        const options = recording ? result.routes.filter(item => recordingRoutes.has(item.id))
          .sort((a, b) => Math.abs(a.duration / 2500 - 35) - Math.abs(b.duration / 2500 - 35)) : result.routes
        for (const item of options) {
          const option = document.createElement('option')
          option.value = item.id
          const estimate = recording && form.elements.quickDemo.checked
            ? Math.ceil(item.duration / 2500) + '초' : Math.ceil(item.duration / 3600) + '시간'
          option.textContent = item.label + ' · ' + item.animal + ' · 약 ' + estimate
          route.append(option)
        }
      }
      if (recording) form.elements.quickDemo.onchange = () => {
        routeOptions().catch(failure => { error.textContent = failure.message })
      }
      recipient.onchange = () => {
        fillRecordingLetter()
        newRecipient.hidden = recipient.value !== '__new__'
        updatePlaces()
        routeOptions().catch(failure => { error.textContent = failure.message })
      }
      updatePlaces()
      await routeOptions().catch(failure => { error.textContent = failure.message })
      form.onsubmit = async event => {
        event.preventDefault()
        error.textContent = ''
        const button = form.querySelector('[type=submit]')
        button.disabled = true
        try {
          const data = { recipient: recipient.value, route: route.value,
            body: form.elements.body.value.trim(), parent: parent || null }
          if (isDemo && form.elements.quickDemo?.checked) data.speed = 2500
          if (sameRegion()) {
            if (!chosen.origin || !chosen.target) throw new Error('출발·도착 장소를 각각 선택해 주세요.')
            data.origin_point = chosen.origin.split(',').map(Number)
            data.target_point = chosen.target.split(',').map(Number)
          }
          await json('/api/letters', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          })
          await onChanged()
          folder = 'sent'
          open()
        } catch (failure) { error.textContent = failure.message }
        finally { button.disabled = false }
      }
    } catch (failure) { error.textContent = failure.message }
  }
  return { open, composeFor: index => compose(undefined, index), letters: legacy, read, refreshIfList }
}
