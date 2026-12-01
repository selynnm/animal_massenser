import { useEffect } from 'react'

type Pair = [number, number]
type Point = { lat: number; lng: number }
export type Delivery = { id: string; animal: string; position: Pair; status: string; arrival: string; planned: Pair[]; past: { id: number; past: Pair[] }[]; events: { type: string; position: Pair }[] }
type Line = { setPath(path: Point[]): void; setMap(map: object | null): void }
type Marker = { position: Point; map: object | null; addEventListener(type: string, listener: () => void): void }
export type Maps = {
  Polyline: new (options: object) => Line
  importLibrary(name: 'marker'): Promise<{ AdvancedMarkerElement: new (options: object) => Marker }>
}

const cutouts = import.meta.glob('../../images/*.{png,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const point = ([lat, lng]: Pair): Point => ({ lat, lng })
const key = 'animal-messenger-deliveries'
export function rememberedDeliveries(): string[] {
  try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
}
export function rememberDelivery(id: string) {
  localStorage.setItem(key, JSON.stringify([...new Set([...rememberedDeliveries(), id])]))
}

function interpolate(previous: Pair[], next: Pair[], fraction: number): Pair[] {
  if (!previous.length || next.length < previous.length || fraction >= 1) return next
  const head = previous[previous.length - 1]
  const tail = [head, ...next.slice(Math.max(0, previous.length - 1))]
  const lengths = tail.slice(1).map((p, i) => Math.hypot(p[0] - tail[i][0], (p[1] - tail[i][1]) * .81))
  let remaining = lengths.reduce((sum, length) => sum + length, 0) * fraction
  const visible = previous.slice(0, -1)
  for (let i = 0; i < lengths.length; i++) {
    if (!lengths[i]) continue
    if (remaining <= lengths[i]) {
      const t = remaining / lengths[i]
      const a = tail[i], b = tail[i + 1]
      return [...visible, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]]
    }
    remaining -= lengths[i]
    visible.push(tail[i + 1])
  }
  return next
}

export function DeliveryTrack({ id, maps, map, onOpen, onUpdate }: {
  id: string; maps: Maps; map: object
  onOpen: (delivery: Delivery) => void
  onUpdate: (delivery: Delivery) => void
}) {
  useEffect(() => {
    let closed = false
    let frame = 0
    let timer = 0
    let marker: Marker | undefined
    let planned: Line | undefined
    const lines = new Map<number, Line>()
    const eventMarkers: Marker[] = []
    let last: Delivery | undefined
    const controller = new AbortController()

    async function start() {
      const { AdvancedMarkerElement } = await maps.importLibrary('marker')
      if (closed) return
      const image = document.createElement('img')
      image.className = 'delivery-marker'
      image.alt = '현재 배달 동물'
      let currentPhoto: string | undefined
      async function poll() {
        try {
          const response = await fetch('/api/deliveries/' + encodeURIComponent(id), { signal: controller.signal })
          if (!response.ok || closed) return
          const data: Delivery = await response.json()
          if (closed) return
          if (!planned) planned = new maps.Polyline({ map, path: data.planned.map(point), strokeColor: '#345e55', strokeOpacity: .14, strokeWeight: 2 })
          const photo = cutouts['../../images/' + data.animal + '.webp'] || cutouts['../../images/' + data.animal + '.png']
          if (photo !== currentPhoto) {
            if (photo) image.src = photo
            else image.removeAttribute('src')
            currentPhoto = photo
          }
          if (!marker) {
            marker = new AdvancedMarkerElement({
              map, content: image, position: point(data.position), title: '배달 정보 보기',
              gmpClickable: true, anchorLeft: '-50%', anchorTop: '-50%',
            })
            marker.addEventListener('gmp-click', () => { if (last) onOpen(last) })
          }
          onUpdate(data)
          data.events.slice(eventMarkers.length).forEach(event => {
            const dot = document.createElement('span')
            dot.className = 'delivery-event'
            eventMarkers.push(new AdvancedMarkerElement({ map, content: dot, position: point(event.position), title: event.type === 'predation' ? '포식으로 인계' : '사냥 이후 인계' }))
          })
          const previous = last
          last = data
          const eastward = previous ? data.position[1] - previous.position[1] : 0
          if (Math.abs(eastward) > .000005 && ['chipmunk', 'leopardcat', 'raccoon'].includes(data.animal)) {
            image.classList.toggle('faces-west', eastward < 0)
          } else if (previous?.animal !== data.animal) {
            image.classList.remove('faces-west')
          }
          const sameSegment = previous?.past.length === data.past.length && previous?.animal === data.animal
          const now = performance.now()
          const draw = (time: number) => {
            if (closed || !marker) return
            const fraction = sameSegment ? Math.min(1, (time - now) / 850) : 1
            data.past.forEach((segment, index) => {
              const path = sameSegment && previous && index === data.past.length - 1
                ? interpolate(previous.past[index].past, segment.past, fraction)
                : segment.past
              let line = lines.get(segment.id)
              if (!line) {
                line = new maps.Polyline({ map, strokeColor: '#245447', strokeOpacity: .95, strokeWeight: 2.5 })
                lines.set(segment.id, line)
              }
              line.setPath(path.map(point))
              if (index === data.past.length - 1) marker!.position = point(path[path.length - 1])
            })
            if (fraction < 1) frame = requestAnimationFrame(draw)
          }
          cancelAnimationFrame(frame)
          frame = requestAnimationFrame(draw)
        } catch {
          // 다음 조회에서 연결을 다시 시도한다.
        } finally {
          if (!closed && last?.status !== '도착 완료') timer = window.setTimeout(poll, 1000)
        }
      }
      void poll()
    }
    void start().catch(error => { if (!closed) console.error('지도 마커를 준비하지 못했습니다.', error.message) })
    return () => {
      closed = true
      controller.abort()
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      if (marker) marker.map = null
      planned?.setMap(null)
      for (const line of lines.values()) line.setMap(null)
      for (const event of eventMarkers) event.map = null
    }
  }, [id, map, maps, onOpen, onUpdate])

  return null
}

