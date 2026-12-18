import { ModalProvider } from '@/providers/ModalProvider'
import moonSvg from '@/shared/assets/icons/theme/moon.svg?raw'
import sunSvg from '@/shared/assets/icons/theme/sun.svg?raw'
import { useTheme } from '@/shared/hooks/useTheme'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'
import { Toaster } from '@/shared/ui/Toast'

import { KitBoard, KitOverlays } from './components'
import s from './Kit.module.scss'

export const Kit = () => {
  const { theme, setTheme } = useTheme()
  const nextTheme = theme === 'light' ? 'dark' : 'light'

  return (
    <ModalProvider>
      <main className={s.page}>
        <header className={s.header}>
          <h1 className={s.title}>Wallet kit</h1>
          <IconActionButton
            icon={<Icon svg={theme === 'light' ? moonSvg : sunSvg} />}
            label={`Switch to ${nextTheme}`}
            onClick={() => setTheme(nextTheme)}
          />
        </header>
        <KitOverlays />
        <KitBoard theme="light" />
        <KitBoard theme="dark" />
      </main>
      <Toaster />
    </ModalProvider>
  )
}
