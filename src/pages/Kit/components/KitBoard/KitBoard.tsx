import { useState } from 'react'

import plusSvg from '@/shared/assets/icons/actions/plus.svg?raw'
import settingsSvg from '@/shared/assets/icons/actions/settings.svg?raw'
import lockSvg from '@/shared/assets/icons/status/lock.svg?raw'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'
import { CopyableAddress } from '@/shared/ui/CopyableAddress'
import { EmptyState } from '@/shared/ui/EmptyState'
import { FilterTabs } from '@/shared/ui/FilterTabs'
import { Icon } from '@/shared/ui/Icon'
import { IconActionButton } from '@/shared/ui/IconActionButton'
import { InputField } from '@/shared/ui/InputField'
import { ListRow } from '@/shared/ui/ListRow'
import { Panel } from '@/shared/ui/Panel'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { SummaryList } from '@/shared/ui/SummaryList'
import { Switch } from '@/shared/ui/Switch'
import { Tabs } from '@/shared/ui/Tabs'
import { TokenIcon } from '@/shared/ui/TokenIcon'
import { formatSignedDelta, formatTokenAmount } from '@/shared/utils/format'

import s from './KitBoard.module.scss'

type Props = {
  theme: 'light' | 'dark'
}

const ChainTabs = [
  { value: 'solana', label: 'Solana' },
  { value: 'avalanche', label: 'Avalanche' },
] as const satisfies { value: string; label: string }[]

const FilterItems = [
  { value: 'all', label: 'All' },
  { value: 'tokens', label: 'Tokens' },
  { value: 'activity', label: 'Activity' },
] as const satisfies { value: string; label: string }[]

const ButtonVariants = ['primary', 'secondary', 'positive', 'negative'] as const

const ButtonSizes = ['sm', 'md', 'lg'] as const

export const KitBoard = (props: Props) => {
  const { theme } = props
  const [chain, setChain] =
    useState<(typeof ChainTabs)[number]['value']>('solana')
  const [filter, setFilter] =
    useState<(typeof FilterItems)[number]['value']>('all')
  const [amount, setAmount] = useState('')
  const [enabled, setEnabled] = useState(true)

  return (
    <section className={s.board} data-theme={theme}>
      <h2 className={s.heading}>{theme}</h2>

      <div className={s.group}>
        <span className={s.label}>Buttons</span>
        {ButtonSizes.map((size) => (
          <div key={size} className={s.wrap}>
            {ButtonVariants.map((variant) => (
              <Button key={variant} size={size} variant={variant}>
                {variant}
              </Button>
            ))}
          </div>
        ))}
        <div className={s.wrap}>
          <Button loading>Signing</Button>
          <Button disabled variant="secondary">
            Disabled
          </Button>
          <Button as="a" href="#/kit" variant="secondary">
            Link
          </Button>
        </div>
        <Button fullWidth size="lg">
          Sign
        </Button>
      </div>

      <div className={s.group}>
        <span className={s.label}>Icon actions</span>
        <div className={s.wrap}>
          <IconActionButton icon={<Icon svg={lockSvg} />} label="Lock" />
          <IconActionButton
            active
            icon={<Icon svg={settingsSvg} />}
            label="Settings"
          />
          <Spinner />
        </div>
      </div>

      <div className={s.group}>
        <span className={s.label}>Tabs</span>
        <Tabs items={ChainTabs} onChange={setChain} value={chain} />
        <FilterTabs items={FilterItems} onChange={setFilter} value={filter} />
      </div>

      <div className={s.group}>
        <span className={s.label}>Inputs</span>
        <InputField
          hint="A comma turns into a dot"
          inputMode="decimal"
          label="Amount"
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0.0"
          value={amount}
        />
        <InputField
          defaultValue="12345"
          error="Wrong password"
          label="Password"
          type="password"
        />
        <div className={s.wrap}>
          <Switch checked={enabled} label="Toggle" onChange={setEnabled} />
          <Switch
            checked={false}
            disabled
            label="Disabled"
            onChange={() => undefined}
          />
        </div>
      </div>

      <div className={s.group}>
        <span className={s.label}>List</span>
        <ListRow
          action={{
            label: 'Buy SOL',
            icon: <Icon svg={plusSvg} />,
            onClick: () => undefined,
          }}
          avatar={<TokenIcon symbol="SOL" />}
          badge={<Badge>RWA</Badge>}
          onClick={() => undefined}
          primaryValue={formatTokenAmount(12_500000000n, 9)}
          secondaryValue="$1,875.20"
          subtitle="Solana"
          title="$SOL"
        />
        <ListRow
          avatar={
            <TokenIcon
              imageUrl="https://invalid.example/usdc.png"
              symbol="USDC"
            />
          }
          primaryValue={formatTokenAmount(1234567_891234n, 6)}
          secondaryValue="$1,234,567.89"
          subtitle="USD Coin"
          title="$USDC"
        />
        <div className={s.wrap}>
          <Badge>gold</Badge>
          <Badge tone="positive">positive</Badge>
          <Badge tone="negative">negative</Badge>
          <Badge tone="warning">warning</Badge>
        </div>
      </div>

      <Panel
        action={<CopyableAddress address="6Mu7abcdefghijkly1Q8" />}
        title="Review"
      >
        <SummaryList
          items={[
            {
              label: 'You send',
              value: formatSignedDelta(-20_000000n, 6, 'USDC'),
              tone: 'negative',
            },
            {
              label: 'You receive',
              value: formatSignedDelta(500000000n, 9, 'SOL'),
              tone: 'positive',
            },
            { label: 'Approval', value: 'Unlimited', tone: 'warning' },
            { label: 'Network fee', value: '0.000005 SOL' },
          ]}
        />
      </Panel>

      <div className={s.group}>
        <span className={s.label}>Loading</span>
        <div className={s.wrap}>
          <Skeleton circle height={40} width={40} />
          <Skeleton height={14} width={160} />
        </div>
      </div>

      <EmptyState
        action={<Button size="sm">Retry</Button>}
        description="Balances are unavailable right now."
        title="Nothing here"
      />
    </section>
  )
}
