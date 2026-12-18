import type { SignRequest } from '@/shared/types/review'

const identities = new WeakMap<SignRequest, number>()
let lastIdentity = 0

const identityOf = (request: SignRequest) => {
  const known = identities.get(request)
  if (known !== undefined) return known
  lastIdentity += 1
  identities.set(request, lastIdentity)
  return lastIdentity
}

export const requestKey = (request: SignRequest) =>
  [JSON.stringify(request), identityOf(request)] as const
