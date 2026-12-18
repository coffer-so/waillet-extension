import { ReasonDictionary } from '../constants'

const isKnownReason = (
  reason: string
): reason is keyof typeof ReasonDictionary => reason in ReasonDictionary

export const reasonCopy = (reason: string | null) => {
  if (reason === null) return null
  return isKnownReason(reason) ? ReasonDictionary[reason] : reason
}
