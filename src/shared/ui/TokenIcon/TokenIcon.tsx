import { type CSSProperties, useState } from 'react'

import cn from 'classnames'

import s from './TokenIcon.module.scss'

type Props = {
  symbol: string
  imageUrl?: string | null
  size?: number
  className?: string
}

const identityColor = (symbol: string) => {
  let hash = 0
  for (const char of symbol.toUpperCase()) {
    hash = char.charCodeAt(0) + ((hash << 5) - hash)
  }
  return `hsl(${Math.abs(hash % 360)}, 65%, 45%)`
}

export const TokenIcon = (props: Props) => {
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
