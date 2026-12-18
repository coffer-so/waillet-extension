import { useNavigate } from 'react-router'

import arrowLeftSvg from '@/shared/assets/icons/arrows/arrow-left.svg?raw'
import { AppRoutes } from '@/shared/constants/routes'
import { useTheme } from '@/shared/hooks/useTheme'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'
import { Switch } from '@/shared/ui/Switch'

import { ConnectedSites } from './components/ConnectedSites'
import { RemoveWallet } from './components/RemoveWallet'
import { ResetWallet } from './components/ResetWallet'
import { SettingsSection } from './components/SettingsSection'
import s from './Settings.module.scss'

const SettingsCopyDictionary = {
  title: 'Settings',
  back: 'Back',
  appearance: 'Appearance',
  darkTheme: 'Dark theme',
} as const satisfies Record<string, string>

export const Settings = () => {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()

  return (
    <div className={s.page}>
      <header className={s.header}>
        <IconActionButton
          icon={<Icon svg={arrowLeftSvg} />}
          label={SettingsCopyDictionary.back}
          onClick={() => void navigate(AppRoutes.home)}
        />
        <h1 className={s.title}>{SettingsCopyDictionary.title}</h1>
      </header>
      <main className={s.sections}>
        <SettingsSection title={SettingsCopyDictionary.appearance}>
          <div className={s.row}>
            <span className={s.rowLabel}>
              {SettingsCopyDictionary.darkTheme}
            </span>
            <Switch
              checked={theme === 'dark'}
              label={SettingsCopyDictionary.darkTheme}
              onChange={(checked) => setTheme(checked ? 'dark' : 'light')}
            />
          </div>
        </SettingsSection>
        <ConnectedSites />
        <RemoveWallet />
        <ResetWallet />
      </main>
    </div>
  )
}
