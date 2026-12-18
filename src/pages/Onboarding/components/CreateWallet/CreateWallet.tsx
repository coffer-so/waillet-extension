import { Navigate, useNavigate } from 'react-router'

import { AppRoutes } from '@/shared/constants/routes'
import { useClipboard } from '@/shared/hooks/useClipboard'
import { Button } from '@/shared/ui/Button'

import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'
import { useOnboarding } from '../../lib/useOnboarding'
import { OnboardingStep } from '../OnboardingStep'

import s from './CreateWallet.module.scss'

export const CreateWallet = () => {
  const { mnemonic } = useOnboarding()
  const navigate = useNavigate()
  const { copy, copied } = useClipboard()

  if (!mnemonic) return <Navigate replace to={AppRoutes.onboarding} />

  const words = mnemonic.split(' ')

  return (
    <OnboardingStep
      footer={
        <Button
          fullWidth
          onClick={() => void navigate(AppRoutes.onboardingBackup)}
          size="lg"
        >
          {OnboardingCopyDictionary.savedPhrase}
        </Button>
      }
      onBack={() => void navigate(AppRoutes.onboarding)}
      subtitle={OnboardingCopyDictionary.createSubtitle}
      title={OnboardingCopyDictionary.createTitle}
    >
      <ol className={s.grid}>
        {words.map((word, index) => (
          <li key={index} className={s.word}>
            <span className={s.index}>{index + 1}</span>
            <span>{word}</span>
          </li>
        ))}
      </ol>
      <Button
        className={s.copy}
        onClick={() => void copy(mnemonic).catch(() => undefined)}
        size="sm"
        variant="secondary"
      >
        {copied
          ? OnboardingCopyDictionary.copiedPhrase
          : OnboardingCopyDictionary.copyPhrase}
      </Button>
    </OnboardingStep>
  )
}
