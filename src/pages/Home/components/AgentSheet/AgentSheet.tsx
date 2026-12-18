import type { KeyboardEvent, ReactNode } from 'react'

import closeSvg from '@/shared/assets/icons/actions/close.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import s from './AgentSheet.module.scss'

type Props = {
  open: boolean
  onClose: () => void
  children: ReactNode
}

const AgentSheetCopyDictionary = {
  title: 'Agent',
  close: 'Close agent',
} as const satisfies Record<string, string>

export const AgentSheet = (props: Props) => {
  const { open, onClose, children } = props
  const state = open ? 'open' : 'closed'

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') onClose()
  }

  return (
    <div
      aria-hidden={!open}
      className={s.root}
      data-state={state}
      inert={!open}
    >
      <div
        className={s.backdrop}
        data-testid="agent-sheet-backdrop"
        onClick={onClose}
      />
      <div
        aria-label={AgentSheetCopyDictionary.title}
        aria-modal="true"
        className={s.sheet}
        onKeyDown={onKeyDown}
        role="dialog"
      >
        <span aria-hidden="true" className={s.handle} />
        <div className={s.top}>
          <h2 className={s.title}>{AgentSheetCopyDictionary.title}</h2>
          <button
            aria-label={AgentSheetCopyDictionary.close}
            className={s.close}
            onClick={onClose}
            type="button"
          >
            <Icon className={s.closeIcon} svg={closeSvg} />
          </button>
        </div>
        <div className={s.body}>{children}</div>
      </div>
    </div>
  )
}
