import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'

import { useSession } from '@/providers/SessionProvider'
import logoSvg from '@/shared/assets/icons/brand/logo.svg?raw'
import { AppRoutes } from '@/shared/constants/routes'
import { WrongPasswordError } from '@/shared/lib/vault/crypto'
import { UnlockCooldownError } from '@/shared/lib/vault/unlock'
import { Button } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { InputField } from '@/shared/ui/InputField'

import { UnlockCopyDictionary } from './lib/UnlockCopyDictionary'
import { unlockSchema } from './lib/unlockSchema'
import { withFade } from './lib/withFade'
import s from './Unlock.module.scss'

export const Unlock = () => {
  const { unlock } = useSession()
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(unlockSchema),
    defaultValues: { password: '' },
  })

  const attemptUnlock = async (password: string) => {
    try {
      await unlock(password)
    } catch (error) {
      if (error instanceof UnlockCooldownError) {
        setError('root', { message: error.message })
      } else if (error instanceof WrongPasswordError) {
        setError(
          'password',
          { message: UnlockCopyDictionary.wrongPassword },
          { shouldFocus: true }
        )
      } else {
        setError('root', { message: UnlockCopyDictionary.failed })
      }
      return false
    }
    await navigate(AppRoutes.home, { replace: true })
    return true
  }

  const onSubmit = handleSubmit(async (values) => {
    await withFade(() => attemptUnlock(values.password))
  })

  return (
    <main className={s.page}>
      <form className={s.form} noValidate onSubmit={onSubmit}>
        <div className={s.hero}>
          <Icon className={s.logo} svg={logoSvg} />
          <h1 className={s.title}>{UnlockCopyDictionary.title}</h1>
          <p className={s.subtitle}>{UnlockCopyDictionary.subtitle}</p>
        </div>
        <div className={s.fields}>
          <InputField
            autoComplete="current-password"
            autoFocus
            error={errors.password?.message}
            label={UnlockCopyDictionary.passwordLabel}
            type="password"
            {...register('password')}
          />
          {errors.root?.message && (
            <p className={s.error} role="alert">
              {errors.root.message}
            </p>
          )}
          <Button fullWidth loading={isSubmitting} size="lg" type="submit">
            {UnlockCopyDictionary.unlock}
          </Button>
        </div>
      </form>
    </main>
  )
}
