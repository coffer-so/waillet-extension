import type { CSSProperties } from 'react'

import cn from 'classnames'

import s from './Skeleton.module.scss'

type Props = {
  width?: number | string
  height?: number | string
  circle?: boolean
  className?: string
}

export const Skeleton = (props: Props) => {
  const { width, height = 14, circle = false, className } = props
  const style: CSSProperties = { width, height }

  return (
    <span
      aria-hidden="true"
      className={cn(s.skeleton, { [s.circle as string]: circle }, className)}
      style={style}
    />
  )
}
