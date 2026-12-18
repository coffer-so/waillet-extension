import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'

import { useSession } from '@/providers/SessionProvider'
import { Button } from '@/shared/ui/Button'
import { InputField } from '@/shared/ui/InputField'
import { Panel } from '@/shared/ui/Panel'

import { UnlockCopyDictionary } from '../constants'
import { unlockSchema } from '../lib/unlockSchema'
import type { UnlockValues } from '../lib/unlockSchema'

import s from './UnlockPrompt.module.scss'

type Props = {
  onUnlocked?: () => void
}

const unlockErrorMessage = (error: unknown) =>
  error instanceof Error && error.name !== 'WrongPasswordError'
    ? error.message
    : UnlockCopyDictionary.wrongPassword

export const UnlockPrompt = (props: Props) => {
  const { onUnlocked } = props
  const { unlock } = useSession()
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<UnlockValues>({
    resolver: zodResolver(unlockSchema),
    defaultValues: { password: '' },
  })

  const onSubmit = async (values: UnlockValues) => {
    try {
      await unlock(values.password)
    } catch (error) {
      setError('password', { message: unlockErrorMessage(error) })
      return
    }
    onUnlocked?.()
  }

  return (
    <Panel title={UnlockCopyDictionary.title}>
      <form className={s.form} noValidate onSubmit={handleSubmit(onSubmit)}>
        <InputField
          {...register('password')}
          autoComplete="current-password"
          error={errors.password?.message}
          label={UnlockCopyDictionary.password}
          type="password"
        />
        <Button fullWidth loading={isSubmitting} type="submit">
          {UnlockCopyDictionary.unlock}
        </Button>
      </form>
    </Panel>
  )
}
