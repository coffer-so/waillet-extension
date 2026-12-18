import { use } from 'react'

import { type ModalApi, ModalContext } from './ModalContext'

export const useModal = (): ModalApi => {
  const api = use(ModalContext)
  if (!api) throw new Error('useModal must be used inside ModalProvider')
  return api
}
