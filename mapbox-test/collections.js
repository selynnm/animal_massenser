import { friends, species } from './directory.js'

const circleKey = 'animal-map-circle'
const dates = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'Asia/Seoul' })
const lock = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'

function button(label, action, className = 'mailbox-secondary') {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = className
  element.textContent = label
  element.onclick = action
  return element
}

export function createCollections(content, mailbox, deliveries, focus, write) {
  let circle = [0, 1, 2]
  try {
    const saved = JSON.parse(localStorage.getItem(circleKey))
    if (Array.isArray(saved)) circle = [...new Set(saved.filter(index => Number.isInteger(index) && friends[index]))]
  } catch {}
  const exchanged = () => mailbox.letters().filter(letter =>
    ['Inbox', 'Sent'].includes(letter.folder === 'Archived' ? letter.origin : letter.folder))

  function animals() {
    const found = species.filter(([id]) => deliveries.some(delivery => delivery.species === id) || exchanged().some(letter => letter.animal === id))
    content.innerHTML = `<h2>Animals</h2><p class="mailbox-intro">Meet your little messengers.</p>
      <div class="collection-count"><span>Your collection</span><strong>${found.length} / ${species.length}</strong></div>
      <progress class="collection-progress" aria-label="Animals collected" value="${found.length}" max="${species.length}"></progress>
      <div class="species-grid"></div>`
    const grid = content.querySelector('.species-grid')
    for (const animal of species) {
      const [id, name, korean, speed, photo] = animal
      const discovered = found.includes(animal)
      const delivery = deliveries.find(item => item.species === id)
      const history = exchanged().filter(letter => letter.animal === id)
      const card = document.createElement(discovered ? 'button' : 'article')
      card.className = 'collection-card species-card' + (discovered ? '' : ' undiscovered')
      card.innerHTML = `<div class="species-photo"><img src="${photo}" alt=""></div><strong>${name}</strong>
        ${discovered ? `<small>${korean}</small><span class="species-status" data-species="${id}"></span>
          <dl><div><dt>Base speed</dt><dd>${speed} km/h</dd></div><div><dt>Letters</dt><dd>${history.length + Number(Boolean(delivery))}</dd></div></dl>`
        : `<small class="species-locked">${lock} Undiscovered</small>`}`
      if (discovered) card.onclick = () => animalDetail(animal, delivery, history)
      grid.append(card)
    }
    refreshAnimals()
  }

  function refreshAnimals() {
    for (const delivery of deliveries) {
      const status = content.querySelector('[data-species="' + delivery.species + '"]')
      const label = delivery.progress < 1 ? 'Delivering' : 'Delivered'
      if (status && status.textContent !== label) status.textContent = label
      const locate = content.querySelector('[data-locate="' + delivery.species + '"]')
      if (locate) locate.hidden = delivery.progress >= 1
    }
    content.querySelectorAll('[data-species]:empty').forEach(status => { status.textContent = 'Discovered' })
  }

  function showHistory(parent, history, back) {
    if (!history.length) {
      const empty = document.createElement('p')
      empty.className = 'mailbox-intro'
      empty.textContent = 'No letters yet.'
      parent.append(empty)
    }
    for (const letter of history) {
      const row = button(letter.title + ' · ' + dates.format(new Date(letter.date)), () => mailbox.read(letter, back), 'history-row')
      parent.append(row)
    }
  }

  function animalDetail(animal, delivery, history) {
    const [id, name, korean, speed, photo] = animal
    content.innerHTML = `<h2>${name}</h2><p class="mailbox-intro">${korean} · Base speed ${speed} km/h</p>
      <div class="species-photo species-detail-photo"><img src="${photo}" alt=""></div>
      <p class="species-status" data-species="${id}"></p><h3>Delivery history</h3>`
    content.prepend(button('‹ Animals', animals, 'mailbox-back'))
    content.closest('#sheet').scrollTop = 0
    if (delivery) {
      const locate = button('Show current location', () => focus(delivery.position))
      locate.dataset.locate = id
      content.insertBefore(locate, content.querySelector('h3'))
      const route = document.createElement('p')
      route.className = 'mailbox-intro'
      route.textContent = delivery.index ? 'Demo delivery · Daejeon → Gwangju' : 'Demo delivery · Seoul → Busan'
      content.append(route)
    }
    if (history.length || !delivery) showHistory(content, history, () => animalDetail(animal, delivery, history))
    refreshAnimals()
  }

  function friendHistory(index) {
    return exchanged().filter(letter => letter.person === friends[index][0]).sort((a, b) => b.date.localeCompare(a.date))
  }

  function showFriends() {
    content.innerHTML = `<h2>Friends</h2><p class="mailbox-intro">Good things travel slowly.</p>
      <label class="circle-search"><span aria-hidden="true">⌕</span><input type="search" placeholder="Find a friend" aria-label="Find a friend"></label>
      <div class="circle-heading"><h3>My Circle</h3><span></span></div>
      <div class="circle-list"></div><div class="circle-directory"></div><p class="mailbox-error" role="alert"></p>`
    const input = content.querySelector('input')
    const list = content.querySelector('.circle-list')
    const directory = content.querySelector('.circle-directory')
    const count = content.querySelector('.circle-heading span')
    function render() {
      const query = input.value.trim().toLowerCase()
      const matches = ([name, city]) => (name + ' ' + city).toLowerCase().includes(query)
      count.textContent = circle.length + (circle.length === 1 ? ' friend' : ' friends')
      list.replaceChildren(...circle.filter(index => matches(friends[index])).map(friendCard))
      directory.replaceChildren()
      for (const [index, friend] of friends.entries()) {
        if (circle.includes(index) || !matches(friend)) continue
        directory.append(button('Add ' + friend[0] + ' · ' + friend[1], () => {
          const next = [...circle, index]
          try {
            localStorage.setItem(circleKey, JSON.stringify(next))
            circle = next
            render()
          } catch { content.querySelector('[role=alert]').textContent = 'Could not save this friend.' }
        }))
      }
      if (!list.children.length && !directory.children.length) directory.textContent = 'No matching friends.'
    }
    input.oninput = render
    render()
  }

  function friendCard(index) {
    const [name, city, , , photo] = friends[index]
    const history = friendHistory(index)
    const card = document.createElement('article')
    card.className = 'collection-card friend-card'
    card.innerHTML = `<button class="friend-profile"><img src="${photo}" alt=""><span><strong>${name}</strong><small>${city}, South Korea</small></span><span aria-hidden="true">›</span></button>
      <dl><div><dt>Letters exchanged</dt><dd>${history.length}</dd></div><div><dt>Last letter</dt><dd>${history.length ? dates.format(new Date(history[0].date)) : '—'}</dd></div></dl>`
    card.querySelector('button').onclick = () => friendDetail(index)
    card.append(button('Write a letter', () => write(index), 'friend-write'))
    return card
  }

  function friendDetail(index) {
    const [name, city, , coordinates, photo] = friends[index]
    content.innerHTML = `<div class="friend-profile"><img src="${photo}" alt=""><span><h2>${name}</h2><small>${city}, South Korea</small></span></div><h3>Letters exchanged</h3>`
    content.prepend(button('‹ Friends', showFriends, 'mailbox-back'))
    content.closest('#sheet').scrollTop = 0
    const heading = content.querySelector('h3')
    const actions = document.createElement('div')
    actions.className = 'circle-directory'
    actions.append(button('Show city on map', () => focus(coordinates, city)), button('Write a letter', () => write(index), 'friend-write'))
    heading.before(actions)
    showHistory(content, friendHistory(index), () => friendDetail(index))
  }

  return { animals, friends: showFriends, refreshAnimals }
}
