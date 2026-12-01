import { species } from './directory.js'
const place = code => ({ seoul: '서울', daejeon: '대전', busan: '부산' })[code] || code

export function createCollections(content, json, mailbox, deliveries, focus, write) {
  function animals() {
    content.innerHTML = '<h2>동물</h2><p class="mailbox-intro">편지를 운반하는 동물들</p><div class="species-grid"></div>'
    const grid = content.querySelector('.species-grid')
    for (const [id, name, korean, speed, photo] of species) {
      const active = deliveries.find(mail => mail.species === id && mail.state === 'animal')
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'collection-card species-card'
      card.innerHTML = '<div class="species-photo"><img alt=""></div><strong></strong><small></small><span class="species-status"></span>'
      card.querySelector('img').src = photo
      card.querySelector('strong').textContent = korean
      card.querySelector('small').textContent = name + ' · ' + speed + ' km/h (시연 기준)'
      card.querySelector('.species-status').textContent = active ? '편지 운반 중' : '현재 운반 중인 편지 없음'
      card.onclick = () => animalDetail(id, korean, name, photo, active)
      grid.append(card)
    }
  }
  function animalDetail(id, korean, name, photo, active) {
    content.innerHTML = '<button class="mailbox-back">‹ 동물</button><h2></h2><p class="mailbox-intro"></p><div class="species-photo species-detail-photo"><img alt=""></div><p class="species-status"></p>'
    content.querySelector('.mailbox-back').onclick = animals
    content.querySelector('h2').textContent = korean
    content.querySelector('.mailbox-intro').textContent = name
    content.querySelector('img').src = photo
    content.querySelector('.species-status').textContent = active ? '편지 운반 중' : '현재 운반 중인 편지 없음'
    if (active) {
      const button = document.createElement('button')
      button.className = 'mailbox-secondary'
      button.textContent = '지도에서 현재 위치 보기'
      button.onclick = () => focus(active.position)
      content.append(button)
    }
  }
  async function friends() {
    content.innerHTML = '<h2>친구</h2><p class="mailbox-intro">로컬 시연 계정</p><div class="circle-directory"></div><p class="mailbox-error" role="alert"></p>'
    const list = content.querySelector('.circle-directory')
    const role = document.createElement('label')
    role.className = 'demo-role'
    role.textContent = '시연 역할 '
    const selector = document.createElement('select')
    selector.onchange = () => {
      localStorage.setItem('animal-demo-role', selector.value)
      location.reload()
    }
    role.append(selector)
    list.append(role)
    try {
      const [people, me, regions, roles] = await Promise.all([
        json('/api/friends'), json('/api/me'), json('/api/regions'), json('/api/demo/people'),
      ])
      const names = new Map(regions.map(region => [region.code, region.full]))
      for (const person of roles) {
        const option = document.createElement('option')
        option.value = person.id
        option.textContent = person.name + ' · ' + (person.city_label || names.get(person.city) || place(person.city))
        selector.append(option)
      }
      selector.value = localStorage.getItem('animal-demo-role') || 'seoul'
      if (!selector.value) { selector.value = 'seoul'; localStorage.setItem('animal-demo-role', 'seoul') }
      const form = document.createElement('form')
      form.className = 'mailbox-form region-form'
      form.innerHTML = '<label>지역 범위<select name="locationMode"><option value="korea">한국 읍·면·동</option><option value="global">해외 도시</option></select></label><label>내 지역 검색<input name="query" type="search" placeholder="시·군·구·읍·면·동"></label><label>내 지역<select name="city" required></select></label><small>해외 도시 데이터: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a></small><button class="mailbox-secondary" type="submit">내 지역 저장</button><p class="mailbox-error" role="alert"></p>'
      const query = form.elements.query
      const city = form.elements.city
      form.elements.locationMode.value = me.profile.city.startsWith('g') ? 'global' : 'korea'
      query.value = names.get(me.profile.city) || (me.profile.city.startsWith('g') ? me.profile.city_label.split(' · ')[0] : '')
      let searchId = 0
      async function matches() {
        const search = ++searchId
        const term = query.value.trim()
        city.replaceChildren()
        if (form.elements.locationMode.value === 'global') {
          if (term.length < 2) return
          try {
            const matches = await json('/api/global/cities?query=' + encodeURIComponent(term))
            if (search !== searchId) return
            for (const item of matches) {
              const option = document.createElement('option')
              option.value = item.id
              option.textContent = item.name + ' · ' + item.country
              city.append(option)
            }
            if ([...city.options].some(item => item.value === me.profile.city)) city.value = me.profile.city
          } catch (failure) { form.querySelector('[role=alert]').textContent = failure.message }
          return
        }
        const matched = term.length >= 2
          ? regions.filter(region => region.full.includes(term)).slice(0, 40) : []
        for (const region of matched) {
          const option = document.createElement('option')
          option.value = region.code
          option.textContent = region.full
          city.append(option)
        }
      }
      query.oninput = matches
      form.elements.locationMode.onchange = () => {
        query.value = ''
        query.placeholder = form.elements.locationMode.value === 'global' ? '예: Tokyo, Paris' : '시·군·구·읍·면·동'
        city.replaceChildren()
      }
      matches()
      form.onsubmit = async event => {
        event.preventDefault()
        try {
          await json('/api/me', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: me.profile.name, city: city.value }),
          })
          location.reload()
        } catch (error) { form.querySelector('[role=alert]').textContent = error.message }
      }
      list.append(form)
      for (const [index, friend] of people.entries()) {
        const card = document.createElement('article')
        card.className = 'collection-card friend-card'
        const title = document.createElement('strong')
        title.textContent = friend.name + ' · ' + (friend.city_label || names.get(friend.city) || place(friend.city))
        const button = document.createElement('button')
        button.className = 'friend-write'
        button.textContent = '편지 쓰기'
        button.onclick = () => write(index)
        card.append(title, button)
        list.append(card)
      }
    } catch (error) {
      content.querySelector('[role=alert]').textContent = error.message
    }
  }
  return { animals, friends, refreshAnimals: () => {} }
}
