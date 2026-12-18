import cn from 'classnames'

import s from './Icon.module.scss'

type Props = {
  svg: string
  className?: string
}

export const Icon = (props: Props) => {
  const { svg, className } = props

  return (
    <span
      dangerouslySetInnerHTML={{ __html: svg }}
      aria-hidden="true"
      className={cn(s.icon, className)}
    />
  )
}
