import type { DappResponse } from './protocol'

export type RpcErrorShape = NonNullable<DappResponse['error']>

export const toDappError = (
  id: string,
  error: RpcErrorShape
): DappResponse => ({
  id,
  error: { code: error.code, message: error.message },
})

export const toDappResult = (id: string, result: unknown): DappResponse => ({
  id,
  result,
})
