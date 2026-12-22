import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { openCollection } from './db.ts'

const root = createRoot(document.getElementById('root')!)

openCollection().then(
  (opened) => root.render(<StrictMode><App opened={opened} /></StrictMode>),
  (error: unknown) => {
    console.error(error)
    root.render(<p role="alert" style={{ padding: 24 }}>Your phrases could not be opened, but nothing was deleted. Close other tabs of this app and reload. If you are in a private window, use a normal one.</p>)
  },
)
