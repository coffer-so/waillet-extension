import type { ComponentType } from 'react'

import cn from 'classnames'

import s from './MessagePart.module.scss'
import { PartRegistry } from './partRegistry'
import type {
  AgentDataName,
  AgentDataTypes,
  AgentMessage,
  AgentMessagePart,
} from './partRegistry'

type Props = {
  part: AgentMessagePart
  role: AgentMessage['role']
}

const dataName = (type: string): AgentDataName | null => {
  const name = type.startsWith('data-') ? type.slice(5) : ''
  return name in PartRegistry ? (name as AgentDataName) : null
}

export const MessagePart = (props: Props) => {
  const { part, role } = props

  if (part.type === 'text') {
    if (part.text === '') return null
    return (
      <p className={cn(s.bubble, role === 'user' ? s.user : s.agent)}>
        {part.text}
      </p>
    )
  }

  const name = dataName(part.type)
  if (!name || !('data' in part)) return null
  const Component = PartRegistry[name] as ComponentType<{
    data: AgentDataTypes[typeof name]
  }>
  return <Component data={part.data as AgentDataTypes[typeof name]} />
}
