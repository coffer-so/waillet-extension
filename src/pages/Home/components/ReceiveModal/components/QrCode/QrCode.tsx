import { useMemo } from 'react'

import { encode } from 'uqr'

import s from './QrCode.module.scss'

type Props = {
  value: string
  label: string
}

const QUIET_ZONE = 4

const toPath = (data: boolean[][]) =>
  data
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')).filter(Boolean)
    )
    .join('')

export const QrCode = (props: Props) => {
  const { value, label } = props
  const { size, path } = useMemo(() => {
    const result = encode(value, { border: 0, ecc: 'M' })
    return { size: result.size, path: toPath(result.data) }
  }, [value])
  const extent = size + QUIET_ZONE * 2

  return (
    <svg
      aria-label={label}
      className={s.qr}
      role="img"
      shapeRendering="crispEdges"
      viewBox={`${-QUIET_ZONE} ${-QUIET_ZONE} ${extent} ${extent}`}
    >
      <rect
        className={s.background}
        height={extent}
        width={extent}
        x={-QUIET_ZONE}
        y={-QUIET_ZONE}
      />
      <path className={s.modules} d={path} />
    </svg>
  )
}
