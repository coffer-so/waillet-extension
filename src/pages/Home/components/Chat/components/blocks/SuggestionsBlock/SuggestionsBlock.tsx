import type { WalletUiBlockOf, WalletUiSuggestion } from '@/shared/lib/walletUi'
import type { ChainId } from '@/shared/types/chain'
import { Badge } from '@/shared/ui/Badge'
import { Button } from '@/shared/ui/Button'

import { BlockCard } from '../../BlockCard'

import s from './SuggestionsBlock.module.scss'

type Props = {
  block: WalletUiBlockOf<'suggestions'>
  chain: ChainId
  items: WalletUiSuggestion[]
  onPrefill: (text: string) => void
}

const SuggestionsCopyDictionary = {
  title: 'Try asking',
  example: 'Example',
} as const satisfies Record<string, string>

export const SuggestionsBlock = (props: Props) => {
  const { items, onPrefill } = props

  if (items.length === 0) return null

  return (
    <BlockCard title={SuggestionsCopyDictionary.title}>
      <ul className={s.chips}>
        {items.map((item, index) => (
          <li key={`${item.command}-${index}`}>
            <Button
              onClick={() => onPrefill(item.command)}
              size="sm"
              variant="secondary"
            >
              <span className={s.command}>{item.command}</span>
              {item.demo && <Badge>{SuggestionsCopyDictionary.example}</Badge>}
            </Button>
          </li>
        ))}
      </ul>
    </BlockCard>
  )
}
