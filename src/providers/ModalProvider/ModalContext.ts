import { type ComponentType, createContext } from 'react'

export type ModalComponent<P> = ComponentType<P & { onClose: () => void }>

export type ModalApi = {
  openModal: <P extends object>(Component: ModalComponent<P>, props: P) => void
  closeModal: () => void
}

export const ModalContext = createContext<ModalApi | null>(null)
