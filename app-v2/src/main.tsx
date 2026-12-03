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
// Navigation 2.2 preview (Liquid Glass B+B): inert unless a preview build sets data-liquid on the root.
import './styles/liquid-bb.css'

// Full glass, or its low-cost form on an older device (ui/glass.ts), before anything is drawn.
initGlass()
// The preview's glass switch and its measurements (preview builds only).
initLiquid()
initPreviewPerf()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <CrashBoundary whole>
      <App />
    </CrashBoundary>
  </React.StrictMode>,
)
