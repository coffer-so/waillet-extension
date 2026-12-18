import { useCallback } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { useAgent } from '@/providers/AgentProvider'
import { useModal } from '@/providers/ModalProvider'
import { useWalletProfiles } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import { Button } from '@/shared/ui/Button'

import { SettingsSection } from '../SettingsSection'

import { RemoveWalletModal } from './components/RemoveWalletModal'
import { RemoveWalletCopyDictionary } from './lib/RemoveWalletCopyDictionary'
import s from './RemoveWallet.module.scss'

// Shown only with two or more wallets; with one, Reset wallet covers removal.
export const RemoveWallet = () => {
  const { profiles, removeWallet } = useWalletProfiles()
  const { logout } = useAgent()
  const { openModal } = useModal()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const active = profiles.find((profile) => profile.active)

  const onConfirm = useCallback(async () => {
    if (!active) return
    await removeWallet(active.id)
    logout()
    queryClient.clear()
    void navigate(AppRoutes.unlock, { replace: true })
  }, [active, removeWallet, logout, queryClient, navigate])

  if (!active || profiles.length < 2) return null

  return (
    <SettingsSection title={RemoveWalletCopyDictionary.title}>
      <div className={s.body}>
        <p className={s.description}>
          {RemoveWalletCopyDictionary.description}
        </p>
        <Button
          fullWidth
          onClick={() => openModal(RemoveWalletModal, { onConfirm })}
          variant="negative"
        >
          {RemoveWalletCopyDictionary.action}
        </Button>
      </div>
    </SettingsSection>
  )
}
