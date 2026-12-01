import { vectorStyle, standardNight } from './map-themes.js'
import * as mapboxgl from '../frontend/node_modules/mapbox-gl/dist/esm/mapbox-gl.js'
import '../frontend/node_modules/mapbox-gl/dist/mapbox-gl.css'

const initialCamera = { center: [127.85, 36.2], zoom: 6.55 }
const worldCamera = { center: [20, 22], zoom: 1.1 }

export async function fixedMap(svg) {
  const accessToken = import.meta.env.MAPBOX_ACCESS_TOKEN?.trim()
  if (!accessToken?.startsWith('pk.')) throw new Error('Set a public Mapbox access token in .env.')
  const custom = !new URLSearchParams(location.search).has('basic')
  let theme = 'dark'
  try { theme = localStorage.getItem('animal-map-theme') === 'light' ? 'light' : 'dark' } catch {}
  const container = document.getElementById('mapbox-map')
  const styleForTheme = () => theme === 'dark' ? standardNight : vectorStyle
  const map = new mapboxgl.Map({
    container, accessToken, style: custom ? styleForTheme() : 'mapbox://styles/mapbox/standard',
    ...initialCamera, projection: 'mercator',
    language: 'en', dragRotate: false, pitchWithRotate: false, touchPitch: false, bearing: 0, pitch: 0, maxPitch: 0,
    attributionControl: true, renderWorldCopies: false,
  })
  map.touchZoomRotate.disableRotation()
  let world = false
  const scope = document.getElementById('map-scope')
  const showScope = value => {
    world = value
    scope.textContent = world ? '한국' : '세계'
    scope.setAttribute('aria-label', world ? 'Switch to Korea map' : 'Switch to world map')
    map.jumpTo(world ? worldCamera : initialCamera)
  }
  scope.onclick = () => showScope(!world)
  document.getElementById('reset-camera').onclick = () => map.jumpTo(world ? worldCamera : initialCamera)
  const button = document.getElementById('theme-toggle')
  button.hidden = !custom
  let pendingCamera
  function applyTheme() {
    if (pendingCamera) {
      map.setProjection('mercator')
      map.jumpTo(pendingCamera)
      pendingCamera = null
      align()
    }
    document.documentElement.dataset.theme = theme
    button.textContent = theme === 'dark' ? '☀' : '☾'
    button.setAttribute('aria-label', 'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme')
  }
  if (custom) map.on('style.load',applyTheme)
  button.onclick = () => {
    if (!map.isStyleLoaded()) return
    theme = theme === 'dark' ? 'light' : 'dark'
    pendingCamera = {center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding()}
    map.setStyle(styleForTheme(), {diff:false})
    try { localStorage.setItem('animal-map-theme',theme) } catch {}
  }
  const project = d3.geoMercator().scale(2500).translate([0,0])
  const viewport = svg.append('g').attr('class','map-viewport')
  function align() {
    const a = project([126,34]), b = project([130,38])
    const screenA = map.project([126,34]), screenB = map.project([130,38])
    const scale = (screenB.x-screenA.x)/(b[0]-a[0])
    viewport.style('--marker-scale',1/scale)
    viewport.attr('transform','translate('+(screenA.x-scale*a[0])+','+(screenA.y-scale*a[1])+') scale('+scale+')')
  }
  map.on('render', align)
  const error = document.getElementById('error')
  map.on('error', () => {
    error.textContent = 'Mapbox could not load map resources. Check the token and allowed URLs.'
    error.hidden = false
  })
  let previousSize = ''

  function fit() {
    const size = container.clientWidth + ':' + container.clientHeight
    if (size === previousSize) return
    previousSize = size
    map.resize()
    svg.attr('viewBox','0 0 '+container.clientWidth+' '+container.clientHeight)
    align()
  }
  let timer
  const observer = new ResizeObserver(() => {
    clearTimeout(timer)
    timer = setTimeout(fit,100)
  })
  observer.observe(container)
  fit()
  await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(new Error('Mapbox connection timed out.')),30000)
    map.once('load', () => {
      clearTimeout(timeout)
      map.jumpTo(initialCamera)
      align()
      error.hidden = true
      container.dataset.connection = 'loaded'
      resolve()
    })
  })
  let cityPopup
  return {
    viewport, projection:project, showWorld: () => showScope(true),
    focus(coordinates, city) {
      cityPopup?.remove()
      map.jumpTo({center: coordinates})
      if (city) cityPopup = new mapboxgl.Popup().setLngLat(coordinates).setText(city).addTo(map)
    },
  }
}

