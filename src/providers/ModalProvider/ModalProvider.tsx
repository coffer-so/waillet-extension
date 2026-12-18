import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { ModalPresenceContext } from '@/shared/ui/Modal'

import {
  type ModalApi,
  type ModalComponent,
  ModalContext,
} from './ModalContext'

const MODAL_EXIT_MS = 220

type OpenModal = {
  key: number
  Component: ModalComponent<object>
  props: object
  closing: boolean
}

type Props = {
  children?: ReactNode
}

export const ModalProvider = (props: Props) => {
  const { children } = props
  const [current, setCurrentState] = useState<OpenModal | null>(null)
  const currentRef = useRef<OpenModal | null>(null)
  const nextKey = useRef(0)
  const exitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearExitTimer = () => {
    if (exitTimer.current) clearTimeout(exitTimer.current)
    exitTimer.current = null
  }

  const setCurrent = (next: OpenModal | null) => {
    currentRef.current = next
    setCurrentState(next)
  }

  useEffect(() => clearExitTimer, [])

  const closeModal = useCallback(() => {
    const open = currentRef.current
    if (!open || open.closing) return
    clearExitTimer()
    setCurrent({ ...open, closing: true })
    exitTimer.current = setTimeout(() => {
      exitTimer.current = null
      if (currentRef.current?.key === open.key) setCurrent(null)
    }, MODAL_EXIT_MS)
  }, [])

  const openModal = useCallback<ModalApi['openModal']>(
    (Component, componentProps) => {
      clearExitTimer()
      nextKey.current += 1
      setCurrent({
        key: nextKey.current,
        closing: false,
        Component: Component as ModalComponent<object>,
        props: componentProps,
      })
    },
    []
  )

  const api = useMemo(
    () => ({ openModal, closeModal }),
    [openModal, closeModal]
  )

  return (
    <ModalContext value={api}>
      {children}
      {current && (
        <ModalPresenceContext
          key={current.key}
          value={{ closing: current.closing }}
        >
          <current.Component {...current.props} onClose={closeModal} />
        </ModalPresenceContext>
      )}
    </ModalContext>
  )
}
