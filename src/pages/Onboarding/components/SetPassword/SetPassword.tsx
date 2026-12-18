import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router'

import { useSession } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import { DuplicateProfileError } from '@/shared/lib/vault/profiles'
import { Button } from '@/shared/ui/Button'
import { InputField } from '@/shared/ui/InputField'

import { OnboardingCopyDictionary } from '../../lib/OnboardingCopyDictionary'
import { setPasswordSchema } from '../../lib/setPasswordSchema'
import { useOnboarding } from '../../lib/useOnboarding'
import { OnboardingStep } from '../OnboardingStep'

import s from './SetPassword.module.scss'

export const SetPassword = () => {
  const { mnemonic } = useOnboarding()
  const { createWallet } = useSession()
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  })

  if (!mnemonic) return <Navigate replace to={AppRoutes.onboarding} />

  const onSubmit = handleSubmit(async (values) => {
    try {
      await createWallet(mnemonic, values.password)
    } catch (error) {
      setError('root', {
        message:
          error instanceof DuplicateProfileError
            ? OnboardingCopyDictionary.duplicateWallet
            : OnboardingCopyDictionary.createFailed,
      })
      return
    }
    void navigate(AppRoutes.home, { replace: true })
  })

  return (
    <form className={s.form} noValidate onSubmit={onSubmit}>
      <OnboardingStep
        footer={
          <>
            {errors.root?.message && (
              <p className={s.error} role="alert">
                {errors.root.message}
              </p>
            )}
            <Button fullWidth loading={isSubmitting} size="lg" type="submit">
              {OnboardingCopyDictionary.createWallet}
            </Button>
          </>
        }
        onBack={() => void navigate(AppRoutes.onboarding)}
        subtitle={OnboardingCopyDictionary.passwordSubtitle}
        title={OnboardingCopyDictionary.passwordTitle}
      >
        <InputField
          autoComplete="new-password"
          error={errors.password?.message}
          label={OnboardingCopyDictionary.passwordLabel}
          type="password"
          {...register('password')}
        />
        <InputField
          autoComplete="new-password"
          error={errors.confirm?.message}
          label={OnboardingCopyDictionary.confirmLabel}
          type="password"
          {...register('confirm')}
        />
      </OnboardingStep>
    </form>
  )
}
