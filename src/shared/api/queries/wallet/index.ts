import type { WalletReply } from '@/shared/types/agent'

import { agentApi } from '../../instances/agent'
import { ApiRoutes } from '../../routes'

export type * from './types'

export const getWallet = async () => {
  const { data } = await agentApi.get<WalletReply>(ApiRoutes.wallet)
  return data
}
