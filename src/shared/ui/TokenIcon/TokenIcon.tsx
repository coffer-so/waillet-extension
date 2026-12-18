import { type CSSProperties, useState } from 'react'

import cn from 'classnames'

import { useTokenIconQuery } from '@/shared/api/queries/tokens/hooks'
import type { TokenRef } from '@/shared/types/chain'

import s from './TokenIcon.module.scss'

type IconToken = Pick<TokenRef, 'chain' | 'id'>

type Props = {
  symbol: string
  imageUrl?: string | null
  token?: IconToken
  size?: number
  className?: string
}

type ResolvedProps = Omit<Props, 'token'> & { token: IconToken }

const identityColor = (symbol: string) => {
  let hash = 0
  for (const char of symbol.toUpperCase()) {
    hash = char.charCodeAt(0) + ((hash << 5) - hash)
  }
  return `hsl(${Math.abs(hash % 360)}, 65%, 45%)`
}

const TokenIconView = (props: Omit<Props, 'token'>) => {
  const { symbol, imageUrl, size = 40, className } = props
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const sizeStyle = { '--token-icon-size': `${size}px` } as CSSProperties

  if (imageUrl && failedUrl !== imageUrl) {
    return (
      <img
        alt={symbol}
        className={cn(s.icon, className)}
        onError={() => setFailedUrl(imageUrl)}
        src={imageUrl}
        style={sizeStyle}
      />
    )
  }

  return (
    <span
      aria-label={symbol}
      className={cn(s.icon, s.fallback, className)}
      role="img"
      style={{ ...sizeStyle, backgroundColor: identityColor(symbol) }}
    >
      {symbol.charAt(0).toUpperCase()}
    </span>
  )
}

const ResolvedTokenIcon = (props: ResolvedProps) => {
  const { token, imageUrl, ...rest } = props
  const { data } = useTokenIconQuery(token)

  return <TokenIconView {...rest} imageUrl={imageUrl ?? data} />
}

export const TokenIcon = (props: Props) => {
  const { token, ...rest } = props

  if (token) return <ResolvedTokenIcon {...rest} token={token} />
  return <TokenIconView {...rest} />
}
