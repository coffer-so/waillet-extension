import { useNavigate } from 'react-router'

import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'
import settingsSvg from '@/shared/assets/icons/actions/settings.svg?raw'
import logoSvg from '@/shared/assets/icons/brand/logo.svg?raw'
import lockSvg from '@/shared/assets/icons/status/lock.svg?raw'
import { ChainDictionary } from '@/shared/config/chains'
import { AppRoutes } from '@/shared/constants/routes'
import type { ChainId } from '@/shared/types/chain'
import { Badge } from '@/shared/ui/Badge'
import { CopyableAddress } from '@/shared/ui/CopyableAddress'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'
import { Tabs } from '@/shared/ui/Tabs'

import s from './HomeHeader.module.scss'

type Props = { address: string | null }

const HomeHeaderCopyDictionary = {
  network: 'Mainnet',
  lock: 'Lock',
  settings: 'Settings',
} as const satisfies Record<string, string>

const CHAIN_ORDER = ['solana', 'avalanche'] as const satisfies ChainId[]

const chainTabs = CHAIN_ORDER.map((chain) => ({
  value: chain,
  label: ChainDictionary[chain].label,
}))

export const HomeHeader = (props: Props) => {
  const { address } = props
  const { activeChain, setActiveChain } = useNetwork()
  const { lock } = useSession()
  const navigate = useNavigate()

  return (
    <header className={s.header}>
      <div className={s.bar}>
        <Icon className={s.logo} svg={logoSvg} />
        <div className={s.identity}>
          {address && <CopyableAddress address={address} />}
          <Badge>{HomeHeaderCopyDictionary.network}</Badge>
        </div>
        <div className={s.actions}>
          <IconActionButton
            icon={<Icon svg={lockSvg} />}
            label={HomeHeaderCopyDictionary.lock}
            onClick={() => void lock()}
          />
          <IconActionButton
            icon={<Icon svg={settingsSvg} />}
            label={HomeHeaderCopyDictionary.settings}
            onClick={() => void navigate(AppRoutes.settings)}
          />
        </div>
      </div>
      <Tabs
        items={chainTabs}
        onChange={(chain) => void setActiveChain(chain)}
        value={activeChain}
      />
    </header>
  )
}
