import { Navigate, Outlet } from 'react-router'

import { useSession } from '@/providers/SessionProvider'
import type { SessionStatus } from '@/providers/SessionProvider'
import { AppRoutes } from '@/shared/constants/routes'
import { Spinner } from '@/shared/ui/Spinner'

import s from './SessionGuard.module.scss'

type ResolvedStatus = Exclude<SessionStatus, 'loading'>

type Props = { allow: ResolvedStatus }

const StatusRouteDictionary = {
  noWallet: AppRoutes.onboarding,
  locked: AppRoutes.unlock,
  unlocked: AppRoutes.home,
} as const satisfies Record<ResolvedStatus, string>

export const SessionGuard = (props: Props) => {
  const { allow } = props
  const { status } = useSession()

  if (status === 'loading') {
    return (
      <div className={s.screen}>
        <Spinner />
      </div>
    )
  }

  if (status !== allow) {
    return <Navigate replace to={StatusRouteDictionary[status]} />
  }

  return <Outlet />
}
