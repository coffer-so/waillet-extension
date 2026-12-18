import { useCallback } from 'react'

import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'

import { useAgent } from '@/providers/AgentProvider'
import { useModal } from '@/providers/ModalProvider'
import { useSession } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import { Button } from '@/shared/ui/Button'

import { SettingsSection } from '../SettingsSection'

import { ResetWalletModal } from './components/ResetWalletModal'
import { ResetWalletCopyDictionary } from './lib/ResetWalletCopyDictionary'
import s from './ResetWallet.module.scss'

export const ResetWallet = () => {
  const { resetWallet } = useSession()
  const { logout } = useAgent()
  const { openModal } = useModal()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  const onConfirm = useCallback(async () => {
    await resetWallet()
    logout()
    queryClient.clear()
    void navigate(AppRoutes.onboarding, { replace: true })
  }, [resetWallet, logout, queryClient, navigate])

  return (
    <SettingsSection title={ResetWalletCopyDictionary.title}>
      <div className={s.body}>
        <p className={s.description}>{ResetWalletCopyDictionary.description}</p>
        <Button
          fullWidth
          onClick={() => openModal(ResetWalletModal, { onConfirm })}
          variant="negative"
        >
          {ResetWalletCopyDictionary.action}
        </Button>
      </div>
    </SettingsSection>
  )
}
