import {
  type MouseEvent,
  type ReactNode,
  use,
  useEffect,
  useId,
  useRef,
} from 'react'

import { createPortal } from 'react-dom'

import closeSvg from '@/shared/assets/icons/actions/close.svg?raw'
import arrowLeftSvg from '@/shared/assets/icons/arrows/arrow-left.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import s from './Modal.module.scss'
import { ModalPresenceContext } from './ModalPresenceContext'

const ModalCopyDictionary = {
  close: 'Close',
  back: 'Back',
} as const satisfies Record<string, string>

type Props = {
  title: ReactNode
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
  onBack?: () => void
}

export const Modal = (props: Props) => {
  const { title, onClose, children, footer, onBack } = props
  const { closing } = use(ModalPresenceContext)
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    if (closing) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [closing])

  const onOverlayClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!closing && event.target === event.currentTarget) onClose()
  }

  const state = closing ? 'closing' : 'open'

  return createPortal(
    <div className={s.overlay} data-state={state} onClick={onOverlayClick}>
      <div
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-modal="true"
        className={s.sheet}
        data-placement="bottom"
        data-state={state}
        role="dialog"
        tabIndex={-1}
      >
        <header className={s.header}>
          <div className={s.heading}>
            {onBack && (
              <button
                aria-label={ModalCopyDictionary.back}
                className={s.back}
                onClick={onBack}
                type="button"
              >
                <Icon className={s.backIcon} svg={arrowLeftSvg} />
              </button>
            )}
            <h2 className={s.title} id={titleId}>
              {title}
            </h2>
          </div>
          <button
            aria-label={ModalCopyDictionary.close}
            className={s.close}
            onClick={onClose}
            type="button"
          >
            <Icon className={s.closeIcon} svg={closeSvg} />
          </button>
        </header>
        <div className={s.body}>{children}</div>
        {footer && <footer className={s.footer}>{footer}</footer>}
      </div>
    </div>,
    document.body
  )
}
