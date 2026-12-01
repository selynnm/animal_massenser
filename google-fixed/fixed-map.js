export async function fixedMap(svg) {
  const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim()
  if (!key) throw new Error('Google Maps API key is missing.')
  await new Promise((resolve, reject) => {
    window.fixedMapsReady = resolve
    window.gm_authFailure = () => {
      const status = document.getElementById('error')
      status.hidden = false
      status.textContent = 'Google Maps authorization failed.'
    }
    const script = document.createElement('script')
    script.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({key, callback:'fixedMapsReady',loading:'async',language:'ko',region:'KR'})
    script.async = true
    script.onerror = reject
    document.head.append(script)
  })
  const maps = window.google.maps
  const map = new maps.Map(document.getElementById('google-map'), {
    center: {lat:36,lng:128}, zoom:6, isFractionalZoomEnabled:true, disableDefaultUI:true,
    gestureHandling:'none', scrollwheel:false, disableDoubleClickZoom:true,
    keyboardShortcuts:false, draggable:false, clickableIcons:false, tilt:0,
    styles: [
      {elementType:'geometry',stylers:[{color:'#B5EBD2'}]},
      {elementType:'labels',stylers:[{visibility:'off'}]},
      {featureType:'water',elementType:'geometry',stylers:[{color:'#50C5DF'}]},
      {featureType:'landscape.natural',elementType:'geometry',stylers:[{color:'#B5EBD2'}]},
      {featureType:'landscape.natural.landcover',elementType:'geometry',stylers:[{color:'#96DDBD'}]},
      {featureType:'road',stylers:[{visibility:'off'}]},
      {featureType:'poi',stylers:[{visibility:'off'}]},
      {featureType:'transit',stylers:[{visibility:'off'}]},
      {featureType:'landscape.man_made',stylers:[{visibility:'off'}]},
    ],
  })
  const container = document.getElementById('google-map')
  const project = d3.geoMercator().scale(2500).translate([0,0])
  const viewport = svg.append('g').attr('class','map-viewport')
  let resolveReady
  const ready = new Promise(resolve => { resolveReady = resolve })
  const overlay = new maps.OverlayView()
  overlay.onAdd = () => {}
  overlay.onRemove = () => {}
  overlay.draw = () => {
    const projection = overlay.getProjection()
    const a = project([126,34]), b = project([130,38])
    const screenA = projection.fromLatLngToContainerPixel(new maps.LatLng(34,126))
    const screenB = projection.fromLatLngToContainerPixel(new maps.LatLng(38,130))
    const scale = (screenB.x-screenA.x)/(b[0]-a[0])
    viewport.attr('transform', 'translate('+(screenA.x-scale*a[0])+','+(screenA.y-scale*a[1])+') scale('+scale+')')
    resolveReady()
  }
  overlay.setMap(map)
  let resizeTimer
  let previousSize = ''
  const fit = () => {
    const size = container.clientWidth + ':' + container.clientHeight
    if (size === previousSize) return
    previousSize = size
    svg.attr('viewBox','0 0 '+container.clientWidth+' '+container.clientHeight)
    // 기기 크기가 바뀔 때만 지도 범위를 다시 맞춘다.
    map.fitBounds({north:38.65,south:33.05,west:125.0,east:131.2}, {top:16,right:16,bottom:120,left:16})
  }
  const observer = new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer=setTimeout(fit,100) })
  observer.observe(container)
  fit()
  await ready
  return {viewport, projection:project}
}

