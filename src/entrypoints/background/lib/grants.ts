import { browser } from 'wxt/browser'

import { parseGrant } from '@/shared/lib/messaging/protocol'
import type { Grant } from '@/shared/lib/messaging/protocol'
import { StorageKeys } from '@/shared/lib/messaging/storageKeys'
import type { ChainId } from '@/shared/types/chain'

const list = async (): Promise<Grant[]> => {
  const stored = (await browser.storage.local.get(StorageKeys.grants))[
    StorageKeys.grants
  ]
  if (!Array.isArray(stored)) return []
  return stored
    .map((item) => parseGrant(item))
    .filter((grant): grant is Grant => grant !== null)
}

const write = (next: Grant[]) =>
  browser.storage.local.set({ [StorageKeys.grants]: next })

const matches = (grant: Grant, chain: ChainId, origin: string) =>
  grant.chain === chain && grant.origin === origin

export const grants = {
  list,
  find: async (chain: ChainId, origin: string) =>
    (await list()).find((grant) => matches(grant, chain, origin)) ?? null,
  save: async (grant: Grant) =>
    write([
      ...(await list()).filter(
        (item) => !matches(item, grant.chain, grant.origin)
      ),
      grant,
    ]),
  remove: async (chain: ChainId, origin: string) =>
    write((await list()).filter((grant) => !matches(grant, chain, origin))),
  clear: () => write([]),
}
