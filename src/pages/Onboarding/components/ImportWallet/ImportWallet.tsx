import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import { AppRoutes } from '@/shared/constants/routes'
import { Button } from '@/shared/ui/Button'
import { InputField } from '@/shared/ui/InputField'

import { importSchema } from '../../lib/importSchema'
import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'
import { useOnboarding } from '../../lib/useOnboarding'
import { OnboardingStep } from '../OnboardingStep'

import s from './ImportWallet.module.scss'

export const ImportWallet = () => {
  const { setMnemonic } = useOnboarding()
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(importSchema),
    defaultValues: { phrase: '' },
  })

  const onSubmit = handleSubmit((values) => {
    setMnemonic(values.phrase)
    void navigate(AppRoutes.onboardingPassword)
  })

  return (
    <form className={s.form} noValidate onSubmit={onSubmit}>
      <OnboardingStep
        footer={
          <Button fullWidth size="lg" type="submit">
            {OnboardingCopyDictionary.continue}
          </Button>
        }
        onBack={() => void navigate(AppRoutes.onboarding)}
        subtitle={OnboardingCopyDictionary.importSubtitle}
        title={OnboardingCopyDictionary.importTitle}
      >
        <InputField
          autoCapitalize="none"
          autoComplete="off"
          error={errors.phrase?.message}
          label={OnboardingCopyDictionary.phraseLabel}
          spellCheck={false}
          {...register('phrase')}
        />
      </OnboardingStep>
    </form>
  )
}
