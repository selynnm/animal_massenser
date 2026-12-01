export const themes = {
  light: { water:'#50C5DF', land:'#B5EBD2', forest:'#96DDBD', natural:'#D4F4D9', plain:'#EFF2D9', label:'#26333c', dot:'#ffffff' },
  dark: { water:'#080b0f', land:'#24292e', forest:'#2c3535', natural:'#293131', plain:'#252b2e', label:'#bac4ca', dot:'#8e9ca2' },
}
export const vectorStyle = 'mapbox://styles/mapbox/light-v11'
export function paintTheme(map, theme) {
  const palette = themes[theme]
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'symbol' || layer.type === 'line' || layer.type === 'fill-extrusion' ||
        /road|bridge|tunnel|building|ferry|transit|boundary/.test(layer.id)) {
      map.setLayoutProperty(layer.id,'visibility','none')
    } else if (layer.type === 'background') {
      map.setPaintProperty(layer.id,'background-color',palette.land)
    } else if (layer.type === 'fill') {
      const color = /water/.test(layer.id) ? palette.water : /park|wood|forest/.test(layer.id) ? palette.forest : /landcover/.test(layer.id) ? palette.natural : palette.plain
      map.setPaintProperty(layer.id,'fill-color',color)
      map.setPaintProperty(layer.id,'fill-outline-color',color)
    }
  }
  document.documentElement.dataset.theme = theme
  document.documentElement.style.setProperty('--city-color',palette.label)
  document.documentElement.style.setProperty('--city-dot',palette.dot)
}

export const standardNight = {
  version: 8,
  sources: {},
  layers: [],
  imports: [{
    id: 'basemap',
    url: 'mapbox://styles/mapbox/standard',
    config: {
      theme: 'monochrome',
      lightPreset: 'night',
      font: 'DIN Pro',
      showPlaceLabels: true,
      showAdminBoundaries: true,
      showPointOfInterestLabels: false,
      showTransitLabels: false,
      showLandmarkIcons: false,
      showLandmarkIconLabels: false,
      show3dObjects: false,
    },
  }],
}
