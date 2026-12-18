import { WelcomeCopyDictionary } from '../../constants'
import type { WelcomeState } from '../../hooks/useWalletWelcome'
import {
  assetKey,
  assetLabel,
  formatDollars,
  formatPercent,
  formatSignedPercent,
} from '../../lib/displayFormat'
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
        <div
          aria-label={WelcomeCopyDictionary.loading}
          className={s.loading}
          role="status"
        >
          <div aria-hidden="true">
            <TypingIndicator />
          </div>
        </div>
      )
    if (state.phase === 'error')
      return <NoticeLine href={null} text={state.text} />
    const portfolio = state.parts.find(
      (part) => part.type === 'data-portfolio'
    )?.data
    const changes = state.parts.find(
      (part) => part.type === 'data-priceChanges'
    )?.data.block.items
    const rates = state.parts.find((part) => part.type === 'data-opportunities')
      ?.data.block
    const held =
      portfolio?.block.tokens
        .filter((token) => token.amount !== '0' && !token.flagged)
        .slice(0, 2) ?? []
    const sample = rates?.asOf ? rates.items.slice(0, 2) : []
    const hasSnapshot = held.length > 0 || sample.length > 0
    const details = state.parts.filter((part) =>
      [
        'data-portfolio',
        'data-positions',
        'data-priceChanges',
        'data-opportunities',
      ].includes(part.type)
    )
    const renderPart = (part: (typeof state.parts)[number], index: number) => (
      <MessagePart key={`${part.type}-${index}`} part={part} role="assistant" />
    )
    return (
      <>
        {hasSnapshot ? (
          <div className={s.snapshot}>
            {portfolio && held.length > 0 ? (
              <>
                <div className={s.header}>
                  <span>
                    Holdings
                    {portfolio.block.coverage !== 'complete' ||
                    portfolio.block.unpriced > 0
                      ? ' · Partial'
                      : ''}
                  </span>
                  <span>Price · 24h</span>
                </div>
                {held.map((token) => {
                  const key = assetKey(portfolio.chain, token.asset)
                  const change = changes?.find(
                    (item) => assetKey(portfolio.chain, item.asset) === key
                  )?.changePct
                  return (
                    <div key={key} className={s.row}>
                      <span>
                        {assetLabel(portfolio.chain, token.asset, token.symbol)}
                      </span>
                      <span>
                        {token.valueUsd === null
                          ? 'Unpriced'
                          : formatDollars(token.valueUsd)}
                      </span>
                      <span
                        className={
                          change && change > 0
                            ? s.up
                            : change && change < 0
                              ? s.down
                              : s.muted
                        }
                      >
                        {change == null ? '—' : formatSignedPercent(change)}
                      </span>
                    </div>
                  )
                })}
              </>
            ) : (
              <>
                <div className={s.header}>
                  <span>Market sample</span>
                  <span>Variable APY</span>
                </div>
                {sample.map((item) => (
                  <div key={item.pool} className={s.row}>
                    <span>{item.symbol}</span>
                    <span className={s.muted}>{item.protocol}</span>
                    <span>{formatPercent(item.apyPct)}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : (
          <MessagePart
            part={{ type: 'text', text: state.answer }}
            role="assistant"
          />
        )}
        {details.length > 0 && (
          <details className={s.details}>
            <summary>Wallet details</summary>
            <div className={s.contents}>{details.map(renderPart)}</div>
          </details>
        )}
        {state.parts.filter((part) => !details.includes(part)).map(renderPart)}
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
