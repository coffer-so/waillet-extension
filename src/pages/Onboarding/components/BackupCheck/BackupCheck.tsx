import { useMemo } from 'react'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router'

import { AppRoutes } from '@/shared/constants/routes'
import { Button } from '@/shared/ui/Button'
import { InputField } from '@/shared/ui/InputField'

import { createBackupCheckSchema } from '../../lib/backupCheckSchema'
import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'
import { useOnboarding } from '../../lib/useOnboarding'
import { OnboardingStep } from '../OnboardingStep'

import s from './BackupCheck.module.scss'

const CHECKED_POSITIONS = [3, 7, 11] as const

export const BackupCheck = () => {
  const { mnemonic } = useOnboarding()
  const navigate = useNavigate()
  const schema = useMemo(() => {
    const words = mnemonic?.split(' ') ?? []
    return createBackupCheckSchema(
      CHECKED_POSITIONS.map((position) => words[position - 1] ?? '')
    )
  }, [mnemonic])
  const {
    register,
    handleSubmit,
    formState: { isValid },
  } = useForm({
    resolver: zodResolver(schema),
    mode: 'onChange',
    defaultValues: { answers: CHECKED_POSITIONS.map(() => '') },
  })

  if (!mnemonic) return <Navigate replace to={AppRoutes.onboarding} />

  const onSubmit = handleSubmit(() => {
    void navigate(AppRoutes.onboardingPassword)
  })

  return (
    <form className={s.form} noValidate onSubmit={onSubmit}>
      <OnboardingStep
        footer={
          <Button disabled={!isValid} fullWidth size="lg" type="submit">
            {OnboardingCopyDictionary.continue}
          </Button>
        }
        onBack={() => void navigate(AppRoutes.onboardingCreate)}
        subtitle={OnboardingCopyDictionary.backupSubtitle}
        title={OnboardingCopyDictionary.backupTitle}
      >
        {CHECKED_POSITIONS.map((position, index) => (
          <InputField
            key={position}
            autoCapitalize="none"
            autoComplete="off"
            label={`${OnboardingCopyDictionary.backupWordLabel} #${position}`}
            spellCheck={false}
            {...register(`answers.${index}`)}
          />
        ))}
      </OnboardingStep>
    </form>
  )
}
