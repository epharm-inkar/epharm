import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './kabinet.css'
import { api } from '@/lib/api'
import { App } from './App'
import { DEMO } from './demo/on'

if (DEMO) {
  // Nothing of the demonstration goes to the server, and nothing comes from it.
  api.defaults.adapter = async (config) => (await import('./demo/server')).demoAdapter(config)
  document.title = 'Кабинет аптек, демонстрация'
  document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
