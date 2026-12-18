import { useEffect, useId, useRef, useState } from 'react'

import cn from 'classnames'

import { useModal } from '@/providers/ModalProvider'
import { useNetwork } from '@/providers/NetworkProvider'
import { useWalletProfiles } from '@/providers/SessionProvider'
import copySvg from '@/shared/assets/icons/actions/copy.svg?raw'
import chevronDownSvg from '@/shared/assets/icons/arrows/chevron-down.svg?raw'
import checkSvg from '@/shared/assets/icons/status/check.svg?raw'
import { ChainDictionary } from '@/shared/config/chains'
import { useClipboard } from '@/shared/hooks/useClipboard'
import type { ChainId, WalletAddresses } from '@/shared/types/chain'
import { Icon } from '@/shared/ui/Icon'
import { shortenAddress } from '@/shared/utils/format'

import s from './AccountSwitcher.module.scss'
import { RenameAccountModal } from './components/RenameAccountModal'
import { WalletOption } from './components/WalletOption'
import { useAccountName } from './lib/useAccountName'

type Props = { addresses: WalletAddresses }

const AccountSwitcherCopyDictionary = {
  rename: 'Rename account',
  copy: 'Copy address',
  copied: 'Address copied',
  accounts: 'Accounts',
  wallets: 'Wallets',
  addWallet: 'Add or import wallet',
} as const satisfies Record<string, string>

const CHAIN_ORDER = ['solana', 'avalanche'] as const satisfies ChainId[]

export const AccountSwitcher = (props: Props) => {
  const { addresses } = props
  const { activeChain, setActiveChain } = useNetwork()
  const { copy, copied } = useClipboard()
  const { openModal } = useModal()
  const { profiles, switchWallet, addWallet } = useWalletProfiles()
  const name = useAccountName(addresses.solana)
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const address = addresses[activeChain]

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const select = (chain: ChainId) => {
    setOpen(false)
    if (chain !== activeChain) void setActiveChain(chain)
  }

  // Switching or adding locks every window; the session guard then routes to
  // unlock or onboarding for the next wallet.
  const selectWallet = (id: string) => {
    setOpen(false)
    if (profiles.some((profile) => profile.id === id && !profile.active))
      void switchWallet(id).catch(() => undefined)
  }

  const add = () => {
    setOpen(false)
    void addWallet().catch(() => undefined)
  }

  return (
    <div ref={anchorRef} className={s.anchor}>
      <div className={s.capsule}>
        <button
          aria-controls={open ? menuId : undefined}
          aria-expanded={open}
          aria-haspopup="menu"
          className={s.trigger}
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          <span className={s.text}>
            <span className={s.name}>{name}</span>
            <span className={s.address} title={address}>
              {shortenAddress(address)}
            </span>
          </span>
          <Icon
            className={cn(s.chevron, { [s.chevronOpen as string]: open })}
            svg={chevronDownSvg}
          />
        </button>
        <button
          aria-label={
            copied
              ? AccountSwitcherCopyDictionary.copied
              : AccountSwitcherCopyDictionary.copy
          }
          className={s.copy}
          onClick={() => {
            copy(address).catch(() => undefined)
          }}
          title={AccountSwitcherCopyDictionary.copy}
          type="button"
        >
          <Icon className={s.copyIcon} svg={copied ? checkSvg : copySvg} />
        </button>
      </div>
      {open && (
        <div
          aria-label={AccountSwitcherCopyDictionary.accounts}
          className={s.menu}
          id={menuId}
          role="menu"
        >
          {CHAIN_ORDER.map((chain) => {
            const active = chain === activeChain
            return (
              <button
                key={chain}
                aria-current={active || undefined}
                className={cn(s.option, { [s.optionActive as string]: active })}
                onClick={() => select(chain)}
                role="menuitem"
                type="button"
              >
                <span className={s.optionText}>
                  <span className={s.optionChain}>
                    {ChainDictionary[chain].label}
                  </span>
                  <span className={s.optionAddress}>
                    {shortenAddress(addresses[chain])}
                  </span>
                </span>
                {active && <Icon className={s.optionCheck} svg={checkSvg} />}
              </button>
            )
          })}
          <div className={s.divider} role="separator" />
          <button
            className={cn(s.option, s.rename)}
            onClick={() => {
              setOpen(false)
              openModal(RenameAccountModal, { name, account: addresses.solana })
            }}
            role="menuitem"
            type="button"
          >
            {AccountSwitcherCopyDictionary.rename}
          </button>
          <div className={s.divider} role="separator" />
          <span className={s.groupLabel}>
            {AccountSwitcherCopyDictionary.wallets}
          </span>
          {profiles.map((profile, index) => (
            <WalletOption
              key={profile.id}
              index={index}
              onSelect={selectWallet}
              profile={profile}
            />
          ))}
          <button
            className={cn(s.option, s.rename)}
            onClick={add}
            role="menuitem"
            type="button"
          >
            {AccountSwitcherCopyDictionary.addWallet}
          </button>
        </div>
      )}
    </div>
  )
}
