import agentSvg from '@/shared/assets/icons/actions/agent.svg?raw'
import receiveSvg from '@/shared/assets/icons/actions/receive.svg?raw'
import sendSvg from '@/shared/assets/icons/actions/send.svg?raw'
import swapSvg from '@/shared/assets/icons/actions/swap.svg?raw'
import { Icon } from '@/shared/ui/Icon'

import s from './ActionTiles.module.scss'

export type HomeAction = 'send' | 'swap' | 'receive' | 'agent'

type Props = {
  onAction: (action: HomeAction) => void
}

const ActionTilesCopyDictionary = {
  send: 'Send',
  swap: 'Swap',
  receive: 'Receive',
  agent: 'Agent',
  actions: 'Wallet actions',
} as const satisfies Record<string, string>

const ACTIONS = [
  { action: 'send', svg: sendSvg },
  { action: 'swap', svg: swapSvg },
  { action: 'receive', svg: receiveSvg },
  { action: 'agent', svg: agentSvg },
] as const satisfies { action: HomeAction; svg: string }[]

export const ActionTiles = (props: Props) => {
  const { onAction } = props

  return (
    <nav aria-label={ActionTilesCopyDictionary.actions} className={s.tiles}>
      {ACTIONS.map(({ action, svg }) => (
        <button
          key={action}
          className={s.tile}
          onClick={() => onAction(action)}
          type="button"
        >
          <Icon className={s.icon} svg={svg} />
          <span className={s.label}>{ActionTilesCopyDictionary[action]}</span>
        </button>
      ))}
    </nav>
  )
}
