import type { ReactNode } from 'react'

type Props = { children: ReactNode }

export const AgentProvider = (props: Props) => {
  const { children } = props
  return children
}
