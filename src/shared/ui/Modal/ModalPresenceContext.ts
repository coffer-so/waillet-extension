import { createContext } from 'react'

export type ModalPresence = {
  closing: boolean
}

export const ModalPresenceContext = createContext<ModalPresence>({
  closing: false,
})
