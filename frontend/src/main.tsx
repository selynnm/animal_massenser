import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import './style.css'
import { DeliveryTrack, rememberDelivery, rememberedDeliveries, type Delivery, type Maps } from './DeliveryTrack'
import { LetterScreens, Navigation, type Tab } from './LetterScreens'

type Region = { name: string; lat: number; lng: number }
type Bounds = { north: number; south: number; east: number; west: number }
type MapData = { bounds: Bounds; regions: Region[] }
type MapView = { fitBounds(bounds: Bounds, padding: number): void }
type MapsWindow = Window & {
  sanneomeoMapsReady?: () => void
  gm_authFailure?: () => void
  google?: { maps: Maps & { Map: new (element: HTMLElement, options: object) => MapView } }
}

let mapsLoading: Promise<NonNullable<MapsWindow['google']>['maps']> | undefined
function loadMaps(reportAuthFailure: () => void) {
  const browser = window as MapsWindow
  browser.gm_authFailure = reportAuthFailure
  if (mapsLoading) return mapsLoading
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) return Promise.reject(new Error('지도 API 키 설정을 확인해 주세요.'))
  mapsLoading = new Promise((resolve, reject) => {
    browser.sanneomeoMapsReady = () => {
      delete browser.sanneomeoMapsReady
      if (browser.google?.maps) resolve(browser.google.maps)
      else reject(new Error('지도를 불러오지 못했습니다.'))
    }
    const script = document.createElement('script')
    const query = new URLSearchParams({ key, callback: 'sanneomeoMapsReady', loading: 'async', language: 'ko', region: 'KR' })
    script.src = 'https://maps.googleapis.com/maps/api/js?' + query
    script.async = true
    script.onerror = () => {
      mapsLoading = undefined
      delete browser.sanneomeoMapsReady
      script.remove()
      reject(new Error('Google Maps에 연결할 수 없습니다. 새로고침해 주세요.'))
    }
    document.head.appendChild(script)
  })
  return mapsLoading
}

const animalNames: Record<string, string> = { chipmunk: '다람쥐', leopardcat: '삵', magpie: '까치', raccoon: '너구리', otter: '수달', waterdeer: '고라니' }
const destinations = { 부산: [35.1796, 129.0756], 전주: [35.8242, 127.148], 제주: [33.4996, 126.5312] }
const arrivalFormat = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: 'numeric', timeZone: 'Asia/Seoul' })
function pathLength(path: [number, number][]) {
  return path.slice(1).reduce((sum, [lat, lng], index) => sum + Math.hypot(lat - path[index][0], (lng - path[index][1]) * .81), 0)
}
function DeliveryPanel({ delivery, close }: { delivery: Delivery; close: () => void }) {
  const end = delivery.planned.at(-1)
  const destination = Object.entries(destinations).find(([, position]) => position[0] === end?.[0] && position[1] === end?.[1])?.[0] ?? '목적지'
  const total = pathLength(delivery.planned)
  const travelled = delivery.past.reduce((sum, segment) => sum + pathLength(segment.past), 0)
  const percent = delivery.status === '도착 완료' ? 100 : total ? Math.min(99, Math.floor(100 * travelled / total)) : 0
  return <aside className="delivery-panel" aria-label="배달 상세 정보" onKeyDown={event => { if (event.key === 'Escape') close() }}>
    <div className="delivery-heading">
      <div><h2>{animalNames[delivery.animal] ?? delivery.animal}</h2><p>편지 번호 {delivery.id.slice(0, 8)}</p></div>
      <button type="button" className="panel-close" aria-label="배달 상세 닫기" onClick={close} autoFocus>×</button>
    </div>
    <dl><div><dt>출발지</dt><dd>서울</dd></div><div><dt>목적지</dt><dd>{destination}</dd></div>
      <div><dt>진행률</dt><dd>{percent}%</dd></div><div><dt>활동 상태</dt><dd>{delivery.status}</dd></div>
      <div className="arrival"><dt>예상 도착</dt><dd>{arrivalFormat.format(new Date(delivery.arrival))}</dd></div>
    </dl>
  </aside>
}

function App() {
  const [tab, setTab] = useState<Tab>('지도')
  const [deliveryIds, setDeliveryIds] = useState(rememberedDeliveries)
  const [mapContext, setMapContext] = useState<{ maps: Maps; map: MapView } | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<{ map: MapView; bounds: Bounds } | null>(null)
  const [status, setStatus] = useState('지도를 불러오는 중입니다.')
  const [ready, setReady] = useState(false)
  const [selectedDelivery, setSelectedDelivery] = useState<Delivery | null>(null)
  const updateSelectedDelivery = useCallback((delivery: Delivery) => {
    setSelectedDelivery(current => current?.id === delivery.id ? delivery : current)
  }, [])

  useEffect(() => {
    let active = true
    let authorizationFailed = false
    async function initialize() {
      try {
        const mapId = import.meta.env.VITE_GOOGLE_MAP_ID?.trim()
        if (!mapId) throw new Error('지도 스타일 ID 설정을 확인해 주세요.')
        const response = await fetch('/api/map')
        if (!response.ok) throw new Error('지도를 준비하려면 Python 서버를 실행해 주세요.')
        const { bounds, regions }: MapData = await response.json()
        const maps = await loadMaps(() => {
          authorizationFailed = true
          if (!active) return
          setReady(false)
          setStatus('Google Maps 인증에 실패했습니다. API 키 제한, API 활성화와 결제 연결을 확인해 주세요.')
        })
        if (!active || authorizationFailed || !container.current) return
        const map = new maps.Map(container.current, {
          mapId, center: regions[0], zoom: 6, tilt: 0, heading: 0,
          disableDefaultUI: true, zoomControl: true, gestureHandling: 'greedy',
          clickableIcons: false, keyboardShortcuts: true,
        })
        view.current = { map, bounds }
        setMapContext({ maps, map })
        map.fitBounds(bounds, 26)
        if (!authorizationFailed) {
          setReady(true)
          setStatus('')
        }
      } catch (error) {
        if (active) setStatus(error instanceof Error ? error.message : '지도를 불러오지 못했습니다.')
      }
    }
    void initialize()
    return () => { active = false }
  }, [])

  return (
    <main>
      <header>
        <h1 className="brand">animal<br />messenger</h1>
        <button className="map-reset" hidden={tab !== '지도'} disabled={!ready} onClick={() => {
          if (view.current) view.current.map.fitBounds(view.current.bounds, 26)
        }}>전국 보기</button>
      </header>
      <section className="map-panel" hidden={tab !== '지도'} aria-label="대한민국 배달 지도">
        <div ref={container} className="map" />
        {status && <p role="status">{status}</p>}
      </section>
      <div className="content" hidden={tab === '지도'}><LetterScreens tab={tab} onDispatch={id => { rememberDelivery(id); setDeliveryIds(rememberedDeliveries()); setTab('지도') }} /></div>
      {mapContext && deliveryIds.map(id => <DeliveryTrack key={id} id={id} {...mapContext} onOpen={setSelectedDelivery} onUpdate={updateSelectedDelivery} />)}
      {tab === '지도' && selectedDelivery && <DeliveryPanel delivery={selectedDelivery} close={() => setSelectedDelivery(null)} />}
      <Navigation tab={tab} change={setTab} />
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
