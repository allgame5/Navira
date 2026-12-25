import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { init } from './store.ts'
import './index.css'

void init()
createRoot(document.getElementById('root')!).render(<App />)
