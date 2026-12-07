import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './main-app'
import { CrashBoundary } from './ui/CrashScreen'
import { initGlass } from './ui/glass'
import { initLiquid } from './ui/liquid'
import { initPreviewPerf } from './ui/preview-perf'
import './index.css'
// The design system loads after the legacy sheet so its :root wins the
// cascade and the aliased legacy tokens repaint the not-yet-relaid screens.
import './styles/system.css'
import './styles/glass.css'
import './styles/shell.css'
import './styles/routine.css'
import './styles/screens.css'
import './styles/cinematic.css'
// Navigation 2.2, Liquid Glass B+B: applies once data-liquid is on the root (initLiquid).
import './styles/liquid-bb.css'

// The typefaces (index.html), on as soon as they are in; until then, and without a network, the fallback fonts.
const fonts = document.querySelector<HTMLLinkElement>('link[data-fonts]')
if (fonts) {
  const on = () => { fonts.media = 'all' }
  if (fonts.sheet) on()
  else fonts.addEventListener('load', on, { once: true })
}

// Full glass, or its low-cost form on an older device (ui/glass.ts), before anything is drawn.
initGlass()
// Liquid Glass B+B; then the preview's measurements (preview builds only).
initLiquid()
initPreviewPerf()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <CrashBoundary whole>
      <App />
    </CrashBoundary>
  </React.StrictMode>,
)
