import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { initSounds } from './sounds.ts'
import { init } from './store.ts'
import './index.css'

void init()
initSounds()
createRoot(document.getElementById('root')!).render(<App />)
