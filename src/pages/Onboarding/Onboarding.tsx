import { useMemo, useState } from 'react'

import { Outlet } from 'react-router'

import { OnboardingContext } from './lib/OnboardingContext'
import type { OnboardingContextValue } from './lib/OnboardingContext'
import s from './Onboarding.module.scss'

export const Onboarding = () => {
  const [mnemonic, setMnemonic] = useState<string | null>(null)
  const value = useMemo<OnboardingContextValue>(
    () => ({ mnemonic, setMnemonic }),
    [mnemonic]
  )

  return (
    <OnboardingContext value={value}>
      <main className={s.page}>
        <Outlet />
      </main>
    </OnboardingContext>
  )
}
