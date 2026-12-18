import cn from 'classnames'

import checkSvg from '@/shared/assets/icons/status/check.svg?raw'
import type { WalletProfile } from '@/shared/lib/vault/profiles'
import { Icon } from '@/shared/ui/Icon'
import { shortenAddress } from '@/shared/utils/format'

import s from '../../AccountSwitcher.module.scss'
import { useAccountName } from '../../lib/useAccountName'

type Props = {
  profile: WalletProfile
  index: number
  onSelect: (id: string) => void
}

const StoredName = (props: { account: string }) => (
  <>{useAccountName(props.account)}</>
)

// Names are scoped by the wallet's Solana address, so each wallet keeps its
// own label and removing one wallet does not rename another.
export const WalletOption = (props: Props) => {
  const { profile, index, onSelect } = props
  const solana = profile.addresses?.solana ?? ''
  return (
    <button
      aria-current={profile.active || undefined}
      className={cn(s.option, { [s.optionActive as string]: profile.active })}
      onClick={() => onSelect(profile.id)}
      role="menuitem"
      type="button"
    >
      <span className={s.optionText}>
        <span className={s.optionChain}>
          {solana ? <StoredName account={solana} /> : `Wallet ${index + 1}`}
        </span>
        {solana && (
          <span className={s.optionAddress}>{shortenAddress(solana)}</span>
        )}
      </span>
      {profile.active && <Icon className={s.optionCheck} svg={checkSvg} />}
    </button>
  )
}
