import { useNavigate } from 'react-router'

import { useWalletProfiles } from '@/providers/SessionProvider'
import logoSvg from '@/shared/assets/icons/brand/logo.svg?raw'
import { AppRoutes } from '@/shared/constants/routes'
import { generateMnemonic } from '@/shared/lib/keyring/mnemonic'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'

import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'
import { useOnboarding } from '../../lib/useOnboarding'

import s from './Welcome.module.scss'

export const Welcome = () => {
  const { setMnemonic } = useOnboarding()
  const navigate = useNavigate()
  const { profiles, cancelAddWallet } = useWalletProfiles()

  const onCreate = () => {
    setMnemonic(generateMnemonic())
    void navigate(AppRoutes.onboardingCreate)
  }

  const onImport = () => {
    setMnemonic(null)
    void navigate(AppRoutes.onboardingImport)
  }

  return (
    <section className={s.welcome}>
      <div className={s.hero}>
        <Icon className={s.logo} svg={logoSvg} />
        <h1 className={s.title}>{OnboardingCopyDictionary.welcomeTitle}</h1>
        <p className={s.subtitle}>{OnboardingCopyDictionary.welcomeSubtitle}</p>
      </div>
      <div className={s.actions}>
        <Button fullWidth onClick={onCreate} size="lg">
          {OnboardingCopyDictionary.createAction}
        </Button>
        <Button fullWidth onClick={onImport} size="lg" variant="secondary">
          {OnboardingCopyDictionary.importAction}
        </Button>
        {profiles.length > 0 && (
          <Button
            fullWidth
            onClick={() => void cancelAddWallet().catch(() => undefined)}
            size="lg"
            variant="secondary"
          >
            {OnboardingCopyDictionary.backToWallets}
          </Button>
        )}
      </div>
    </section>
  )
}
