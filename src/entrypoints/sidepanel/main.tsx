import { lazy, StrictMode, Suspense } from 'react'

import { createRoot } from 'react-dom/client'

import '@/shared/assets/styles/main.scss'

const Kit =
  import.meta.env.DEV && location.hash === '#/kit'
    ? lazy(() =>
        import('@/pages/Kit').then((module) => ({ default: module.Kit }))
      )
    : null

const root = document.getElementById('root')

if (root) {
  createRoot(root).render(
    <StrictMode>
      {Kit ? (
        <Suspense>
          <Kit />
        </Suspense>
      ) : (
        <div>CWallet</div>
      )}
    </StrictMode>
  )
}
