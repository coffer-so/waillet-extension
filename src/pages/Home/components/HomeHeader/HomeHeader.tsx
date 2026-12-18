import { useNavigate } from 'react-router'

import agentSvg from '@/shared/assets/icons/actions/agent.svg?raw'
import settingsSvg from '@/shared/assets/icons/actions/settings.svg?raw'
import logoSvg from '@/shared/assets/icons/brand/logo.svg?raw'
import { AppRoutes } from '@/shared/constants/routes'
import type { WalletAddresses } from '@/shared/types/chain'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'

import { AccountSwitcher } from './components/AccountSwitcher'
import s from './HomeHeader.module.scss'

type Props = {
  addresses: WalletAddresses | null
  onOpenAgent: () => void
}

const HomeHeaderCopyDictionary = {
  agent: 'Open agent',
  settings: 'Settings',
} as const satisfies Record<string, string>

export const HomeHeader = (props: Props) => {
  const { addresses, onOpenAgent } = props
  const navigate = useNavigate()

  return (
    <header className={s.header}>
      <Icon className={s.logo} svg={logoSvg} />
      <div className={s.account}>
        {addresses && <AccountSwitcher addresses={addresses} />}
      </div>
      <IconActionButton
        icon={<Icon svg={agentSvg} />}
        label={HomeHeaderCopyDictionary.agent}
        onClick={onOpenAgent}
      />
      <IconActionButton
        icon={<Icon svg={settingsSvg} />}
        label={HomeHeaderCopyDictionary.settings}
        onClick={() => void navigate(AppRoutes.settings)}
      />
    </header>
  )
}
