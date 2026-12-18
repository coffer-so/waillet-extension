import { useSession } from '@/providers/SessionProvider'

import { BalanceBar } from './components/BalanceBar'
import { Chat } from './components/Chat'
import { HomeHeader } from './components/HomeHeader'
import s from './Home.module.scss'

export const Home = () => {
  const { addresses } = useSession()

  return (
    <div className={s.home}>
      <HomeHeader addresses={addresses} />
      <main className={s.content}>
        <Chat aboveComposer={<BalanceBar addresses={addresses} />} />
      </main>
    </div>
  )
}
