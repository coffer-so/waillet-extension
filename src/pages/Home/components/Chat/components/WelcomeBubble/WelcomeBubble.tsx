import { WelcomeCopyDictionary } from '../../constants'
import type { WelcomeState } from '../../hooks/useWalletWelcome'
import { MessagePart } from '../MessagePart'
import { NoticeLine } from '../NoticeLine'
import { TypingIndicator } from '../TypingIndicator'

import s from './WelcomeBubble.module.scss'

type Props = {
  state: Exclude<WelcomeState, { phase: 'idle' }>
}

const WELCOME_LABEL = 'Wallet overview'

export const WelcomeBubble = (props: Props) => {
  const { state } = props

  const renderContent = () => {
    if (state.phase === 'loading')
      return (
        <div aria-label={WelcomeCopyDictionary.loading} className={s.loading}>
          <TypingIndicator />
        </div>
      )
    if (state.phase === 'error')
      return <NoticeLine href={null} text={state.text} />
    return (
      <>
        <MessagePart
          part={{ type: 'text', text: state.answer }}
          role="assistant"
        />
        {state.parts.map((part, index) => (
          <MessagePart
            key={`${part.type}-${index}`}
            part={part}
            role="assistant"
          />
        ))}
      </>
    )
  }

  return (
    <section
      aria-busy={state.phase === 'loading' || undefined}
      aria-label={WELCOME_LABEL}
      className={s.welcome}
      data-phase={state.phase}
    >
      {renderContent()}
    </section>
  )
}
