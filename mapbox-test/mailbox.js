import { friends, species } from './directory.js'

const storageKey = 'animal-map-mailbox'
const folders = ['Inbox', 'Sent', 'Drafts', 'Archived']
const animals = species.filter(([id]) => id !== 'otter')
const samples = [
  { id: 'sample-jeju', folder: 'Inbox', person: '섬별', title: 'A letter from Jeju', body: '바닷바람이 좋은 날이야. 다음에 함께 걷자!', date: '2026-11-29T01:00:00Z' },
  { id: 'sample-busan', folder: 'Sent', person: '바람콩', title: 'To a friend in Busan', body: 'A little something for you.', date: '2026-11-30T00:00:00Z', status: 'On the way' },
]
const dateFormat = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Seoul' })
const envelope = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></svg>'

export function createMailbox(content) {
  let folder = 'Inbox'
  let letters = samples
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved)) letters = saved
  } catch {}

  function save(letter) {
    const next = [letter, ...letters.filter(item => item.id !== letter.id)]
    localStorage.setItem(storageKey, JSON.stringify(next))
    letters = next
  }

  function open() {
    content.innerHTML = `
      <h2>Mailbox</h2>
      <p class="mailbox-intro">Send a little piece of your world.</p>
      <button class="mailbox-write" type="button">✎ Write a letter</button>
      <div class="mailbox-tabs" role="group" aria-label="Mailbox folders"></div>
      <ul class="mailbox-rows"></ul>`
    content.querySelector('.mailbox-write').onclick = () => compose()
    const tabs = content.querySelector('.mailbox-tabs')
    const rows = content.querySelector('.mailbox-rows')
    for (const name of folders) {
      const button = document.createElement('button')
      button.textContent = name
      button.setAttribute('aria-pressed', String(name === folder))
      button.onclick = () => { folder = name; open(); content.querySelector('[aria-pressed=true]').focus() }
      tabs.append(button)
    }
    for (const letter of letters.filter(item => item.folder === folder)) {
      const row = document.createElement('li')
      row.innerHTML = `<button class="mailbox-row"><span class="mailbox-icon">${envelope}</span>
        <span class="mailbox-copy"><strong></strong><small></small><span></span></span>
        <span class="mailbox-meta"><time></time><small></small></span></button>`
      row.querySelector('strong').textContent = letter.title
      row.querySelector('.mailbox-copy small').textContent = (letter.folder === 'Inbox' || letter.origin === 'Inbox' ? 'From ' : 'To ') + letter.person
      row.querySelector('.mailbox-copy span').textContent = letter.body
      row.querySelector('time').textContent = dateFormat.format(new Date(letter.date))
      const status = row.querySelector('.mailbox-meta small')
      if (letter.folder === 'Sent') {
        status.textContent = letter.status
        if (letter.deliveryId) fetch('/api/deliveries/' + encodeURIComponent(letter.deliveryId))
          .then(response => response.ok ? response.json() : null)
          .then(delivery => { if (delivery) status.textContent = delivery.status === '도착 완료' ? 'Delivered' : 'On the way' })
          .catch(() => {})
      }
      row.querySelector('button').onclick = () => letter.folder === 'Drafts' ? compose(letter) : read(letter)
      rows.append(row)
    }
    if (!rows.children.length) rows.innerHTML = '<li class="mailbox-empty">No letters here yet.</li>'
  }

  function read(letter, back = open) {
    content.innerHTML = '<button class="mailbox-back">‹ Mailbox</button><h2></h2><p class="mailbox-intro"></p><p class="mailbox-body"></p><button class="mailbox-secondary"></button><p role="alert"></p>'
    content.querySelector('.mailbox-back').textContent = back === open ? '‹ Mailbox' : '‹ Back'
    content.querySelector('.mailbox-back').onclick = back
    content.querySelector('h2').textContent = letter.title
    content.querySelector('.mailbox-intro').textContent = letter.person + ' · ' + dateFormat.format(new Date(letter.date))
    content.querySelector('.mailbox-body').textContent = letter.body
    const action = content.querySelector('.mailbox-secondary')
    action.textContent = letter.folder === 'Archived' ? 'Restore letter' : 'Archive letter'
    action.onclick = () => {
      try {
        save(letter.folder === 'Archived'
          ? { ...letter, folder: letter.origin }
          : { ...letter, origin: letter.folder, folder: 'Archived' })
        back()
      } catch { content.querySelector('[role=alert]').textContent = 'Could not update letter storage.' }
    }
  }

  function compose(draft, friendIndex) {
    content.innerHTML = `
      <button class="mailbox-back">‹ Mailbox</button><h2>Write a letter</h2>
      <form class="mailbox-form">
        <label>To<select name="recipient">${friends.map(([name, city], index) => `<option value="${index}">${name} · ${city}</option>`).join('')}</select></label>
        <label>Delivery animal<select name="animal">${animals.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
        <label>Title<input name="title" required maxlength="120"></label>
        <label>Letter<textarea name="body" required rows="4" maxlength="10000"></textarea></label>
        <p class="mailbox-intro">Simulated delivery. Letters are stored in this browser.</p>
        <p class="mailbox-error" role="alert"></p>
        <button class="mailbox-write" name="action" value="send">Start delivery</button>
        <button class="mailbox-secondary" name="action" value="draft">Save draft</button>
      </form>`
    content.querySelector('.mailbox-back').onclick = open
    const form = content.querySelector('form')
    const { recipient, animal, title, body } = form.elements
    if (draft) {
      recipient.value = draft.recipient
      animal.value = draft.animal
      title.value = draft.title
      body.value = draft.body
    }
    if (friendIndex !== undefined) recipient.value = friendIndex
    form.onsubmit = async event => {
      event.preventDefault()
      const error = form.querySelector('[role=alert]')
      const [person, , destination] = friends[Number(recipient.value)]
      const letter = { id: draft?.id ?? crypto.randomUUID(), person, recipient: recipient.value,
        animal: animal.value, title: title.value.trim(), body: body.value.trim(), date: new Date().toISOString(), folder: 'Drafts' }
      if (!letter.title || !letter.body) {
        error.textContent = 'Enter a title and a letter.'
        return
      }
      const buttons = form.querySelectorAll('button')
      buttons.forEach(button => { button.disabled = true })
      try {
        save(letter)
        if (event.submitter.value === 'send') {
          const response = await fetch('/api/deliveries', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ animal: letter.animal, destination }),
          })
          if (!response.ok) {
            if (response.status === 422 && destination === '제주') throw new Error('Choose a magpie for delivery to Jeju. Your draft was saved.')
            throw new Error('Delivery could not start. Your draft was saved.')
          }
          const delivery = await response.json()
          save({ ...letter, folder: 'Sent', deliveryId: delivery.id, status: 'On the way' })
          folder = 'Sent'
        } else folder = 'Drafts'
        if (form.isConnected && !content.closest('[hidden]')) open()
      } catch (failure) {
        error.textContent = failure.message
      } finally {
        buttons.forEach(button => { button.disabled = false })
      }
    }
  }
  return { open, composeFor: index => compose(undefined, index), letters: () => letters, read }
}
