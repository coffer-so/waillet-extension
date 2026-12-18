import { StrictMode } from 'react'

import { createRoot } from 'react-dom/client'

import '@/shared/assets/styles/main.scss'

const root = document.getElementById('root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      <div>CWallet</div>
    </StrictMode>
  )
}
