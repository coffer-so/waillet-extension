import closeSvg from '@/shared/assets/icons/actions/close.svg?raw'
import { ChainDictionary } from '@/shared/config/chains'
import { Icon } from '@/shared/ui/Icon'
import { ListRow } from '@/shared/ui/ListRow'
import { TokenIcon } from '@/shared/ui/TokenIcon'
import { shortenAddress } from '@/shared/utils/format'

import { SettingsSection } from '../SettingsSection'

import s from './ConnectedSites.module.scss'
import { useGrants } from './lib/useGrants'

const ConnectedSitesCopyDictionary = {
  title: 'Connected sites',
  empty: 'No connected sites',
  revoke: 'Revoke',
} as const satisfies Record<string, string>

const siteInitial = (origin: string) => {
  try {
    return new URL(origin).hostname
  } catch {
    return origin
  }
}

export const ConnectedSites = () => {
  const { data, loading, revoke } = useGrants()

  return (
    <SettingsSection title={ConnectedSitesCopyDictionary.title}>
      {!loading && data.length === 0 && (
        <p className={s.empty}>{ConnectedSitesCopyDictionary.empty}</p>
      )}
      {data.length > 0 && (
        <ul className={s.list}>
          {data.map((grant) => (
            <li key={`${grant.chain}:${grant.origin}`} data-grant>
              <ListRow
                action={{
                  label: `${ConnectedSitesCopyDictionary.revoke} ${grant.origin}`,
                  icon: <Icon svg={closeSvg} />,
                  onClick: () => void revoke(grant),
                }}
                avatar={<TokenIcon symbol={siteInitial(grant.origin)} />}
                subtitle={`${ChainDictionary[grant.chain].label} · ${shortenAddress(grant.address)}`}
                title={grant.origin}
              />
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  )
}
