import { useNetwork } from '@/providers/NetworkProvider'
import { useSession } from '@/providers/SessionProvider'

import { Balances } from './components/Balances'
import { Chat } from './components/Chat'
import { HomeHeader } from './components/HomeHeader'
import s from './Home.module.scss'

export const Home = () => {
  const { activeChain } = useNetwork()
  const { addresses } = useSession()
  const address = addresses?.[activeChain] ?? null

  return (
    <div className={s.page}>
      <HomeHeader address={address} />
      <main className={s.content}>
        <Balances address={address} chain={activeChain} />
        <div className={s.chat}>
          <Chat />
        </div>
      </main>
    </div>
  )
}
