import React, { useState } from 'react'

const photos = import.meta.glob('../../images/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const animals = {
  chipmunk: '다람쥐', leopardcat: '삵', magpie: '까치',
  raccoon: '너구리', otter: '수달', waterdeer: '고라니',
}
type Animal = keyof typeof animals
type Stop = { animal: Animal; time: string; note: string }
type Letter = { title: string; route: string; direction: '받은 편지' | '보낸 편지' | '작성 중'; status: string; stops: Stop[]; body?: string }
const examples: Letter[] = [
  { title: '부산에 있는 친구에게', route: '서울 → 부산', direction: '보낸 편지', status: '배달 중', stops: [
    { animal: 'chipmunk', time: '11월 30일 · 09:00', note: '서울에서 편지를 받아 출발했습니다.' },
    { animal: 'leopardcat', time: '12월 1일 · 01:20', note: '숲에서 편지를 발견해 이어받았습니다.' },
    { animal: 'magpie', time: '12월 2일 · 08:30', note: '삵에게서 편지를 이어받아 이동 중입니다.' },
  ] },
  { title: '제주에서 온 편지', route: '제주 → 서울', direction: '받은 편지', status: '도착 완료', body: '바닷바람이 좋은 날이야. 다음에 함께 걷자!', stops: [
    { animal: 'magpie', time: '11월 29일 · 10:00', note: '제주에서 출발해 서울에 편지를 전달했습니다.' },
  ] },
  { title: '전주에 있는 친구에게', route: '서울 → 전주', direction: '보낸 편지', status: '휴식 중', stops: [
    { animal: 'raccoon', time: '11월 30일 · 11:00', note: '이동을 잠시 멈추고 쉬고 있습니다.' },
  ] },
]
const friends = [{ name: '바람콩', region: '부산' }, { name: '섬별', region: '제주' }, { name: '달호두', region: '전주' }]
const tabs = ['지도', '편지함', '동물', '친구'] as const
export type Tab = typeof tabs[number]
const filters = ['전체', '받은 편지', '보낸 편지'] as const

const icons: Record<Tab, string> = {
  지도: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
  편지함: 'M3 5h18v14H3z M3 5l9 8 9-8',
  동물: 'M7 14c-3 1-3 6 1 6 2 0 2-1 4-1s2 1 4 1c4 0 4-5 1-6-2-1-2-4-5-4s-3 3-5 4z M5 8h.01 M9 5h.01 M15 5h.01 M19 8h.01',
  친구: 'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M18 14a4 4 0 0 1 3 4v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M17 3a4 4 0 0 1 0 8',
}

export function Navigation({ tab, change }: { tab: Tab; change: (tab: Tab) => void }) {
  return <nav className="navigation" aria-label="주 메뉴">{tabs.map(item => (
    <button key={item} aria-current={item === tab ? 'page' : undefined} onClick={() => change(item)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[item]} /></svg>
      {item}
    </button>
  ))}</nav>
}

function Photo({ animal }: { animal: Animal }) {
  return <img className="animal-photo" src={photos['../../images/' + animal + '.jpg']} alt={animals[animal]} />
}

export function LetterScreens({ tab, onDispatch }: { tab: Tab; onDispatch: (id: string) => void }) {
  const [filter, setFilter] = useState<typeof filters[number]>('전체')
  const [letter, setLetter] = useState<Letter | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [friend, setFriend] = useState(friends[0].name)
  const [animal, setAnimal] = useState<Animal>('chipmunk')
  const [body, setBody] = useState('')
  const [demo, setDemo] = useState(false)
  const [event, setEvent] = useState('none')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')

  async function dispatch() {
    if (sending || !body.trim()) return
    setSending(true)
    setMessage('')
    try {
      const destination = friends.find(item => item.name === friend)?.region
      const response = await fetch('/api/deliveries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ animal, destination, mode: demo ? 'demo' : 'normal', event: demo ? event : 'none' }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '배달을 시작할 수 없습니다.')
      setBody('')
      setDrafting(false)
      onDispatch(data.id)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '배달 서버에 연결할 수 없습니다.')
    } finally {
      setSending(false)
    }
  }
  const [drafts, setDrafts] = useState<Letter[]>([])
  const letters = [...drafts, ...examples]

  if (tab === '동물') return <div className="screen"><h2>동물</h2><ul className="rows">{Object.entries(animals).map(([key, name]) => <li className="entry" key={key}><Photo animal={key as Animal} /><strong>{name}</strong></li>)}</ul></div>
  if (tab === '친구') return <div className="screen"><h2>친구</h2><p className="muted">가상 친구 목록</p><ul className="rows">{friends.map(item => <li className="entry" key={item.name}><strong>{item.name}</strong><span className="muted">{item.region}</span></li>)}</ul></div>

  if (drafting) return <div className="screen">
    <button className="back" onClick={() => setDrafting(false)}>‹ 편지함</button>
    <h2>편지 쓰기</h2>
    <form onSubmit={event => {
      event.preventDefault()
      if (!body.trim()) return
      const recipient = friends.find(item => item.name === friend)!
      setDrafts([{ title: recipient.name + '에게', route: '서울 → ' + recipient.region, direction: '작성 중', status: '작성 중', body: body.trim(), stops: [{ animal, time: '', note: '' }] }, ...drafts])
      setBody('')
      setFilter('전체')
      setDrafting(false)
    }}>
      <label>받는 친구<select value={friend} onChange={event => setFriend(event.target.value)}>{friends.map(item => <option key={item.name}>{item.name}</option>)}</select></label>
      <label>배달 동물<select value={animal} onChange={event => setAnimal(event.target.value as Animal)}>{Object.entries(animals).map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select></label>
      <label>편지 내용<textarea required rows={6} value={body} onChange={event => setBody(event.target.value)} /></label>
      <p className="muted">임시 저장한 편지는 새로고침하면 사라집니다.</p>
      <label className="demo-toggle"><input type="checkbox" checked={demo} onChange={e => setDemo(e.target.checked)} /> 시간 가속 시연</label>
      {demo && <label>인계 사건<select value={event} onChange={e => setEvent(e.target.value)}><option value="none">없음</option><option value="predation">포식</option><option value="hunting">사냥</option></select></label>}
      <p className="muted">로컬 가상 배달입니다. 실제 수신자에게 편지 본문을 전달하지 않습니다.</p>
      {message && <p role="alert">{message}</p>}
      <button type="button" className="primary" disabled={sending || !body.trim()} onClick={() => void dispatch()}>{sending ? '배달 준비 중' : '가상 배달 시작'}</button>
      <button type="submit" disabled={sending || !body.trim()}>이 화면에 임시 저장</button>
    </form>
  </div>

  if (letter) return <article className="screen">
    <button className="back" onClick={() => setLetter(null)}>‹ 편지함</button>
    <div className="journey-heading"><span>편지의 여행</span><h2>{letter.route}</h2><p className="muted">{letter.status === '작성 중' ? '작성 중' : '가상 배달 기록 · 동물 ' + new Set(letter.stops.map(stop => stop.animal)).size + '마리'}</p></div>
    {letter.body && <p className="letter-body">{letter.body}</p>}
    {letter.status !== '작성 중' && <ol className="timeline">
      {letter.stops.map((stop, index) => <li key={stop.animal}>
        <span className="step">{index + 1}</span>
        <div><strong>{animals[stop.animal]}</strong><p className="muted">{stop.time}</p><p>{stop.note}</p></div>
        <Photo animal={stop.animal} />
      </li>)}
      <li><span className="step">{letter.stops.length + 1}</span><div><strong>{letter.route.split(' → ')[1]} · 최종 목적지</strong><p className="muted">{letter.status === '도착 완료' ? '도착 완료' : '도착 예정'}</p></div></li>
    </ol>}
  </article>

  return <div className="screen">
    <div className="screen-heading"><h2>편지함</h2><button className="compose" aria-label="편지 쓰기" onClick={() => setDrafting(true)}>+</button></div>
    <p className="muted">가상 편지 · 전체 {letters.length}통</p>
    <div className="filters" aria-label="편지 분류">{filters.map(item => (
      <button key={item} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item} {letters.filter(row => item === '전체' || row.direction === item).length}</button>
    ))}</div>
    <ul className="rows">{letters.filter(item => filter === '전체' || item.direction === filter).map((item, index) => (
      <li key={index}><button className="entry letter-row" onClick={() => setLetter(item)}>
        <Photo animal={item.stops.at(-1)!.animal} />
        <span><strong>{item.title}</strong><small>{item.route} · {animals[item.stops.at(-1)!.animal]}</small><span>{item.status}</span></span>
        <span className="arrow" aria-hidden="true">›</span>
      </button></li>
    ))}</ul>
  </div>
}

