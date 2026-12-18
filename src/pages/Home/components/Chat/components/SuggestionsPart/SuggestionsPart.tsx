import type { ComponentProps } from 'react'

import { useChatActions } from '../../context'
import { SuggestionsBlock } from '../blocks'

type Props = Omit<ComponentProps<typeof SuggestionsBlock>, 'onPrefill'>

export const SuggestionsPart = (props: Props) => {
  const { prefill } = useChatActions()

  return <SuggestionsBlock {...props} onPrefill={prefill} />
}
