import { buildSignInMessage } from '@/shared/chains/solana/signInMessage'
import type { DappMethod } from '@/shared/lib/messaging/protocol'
import type { ExecuteResult, SignRequest } from '@/shared/types/review'

const toBase64 = (text: string) =>
  btoa(
    Array.from(new TextEncoder().encode(text), (byte) =>
      String.fromCharCode(byte)
    ).join('')
  )

const mismatch = () => new Error('Result does not fit the request')

const signatureOf = (result: ExecuteResult | undefined) => {
  if (result?.kind !== 'signature') throw mismatch()
  return result.signature
}

const signedOf = (result: ExecuteResult | undefined) => {
  if (result?.kind !== 'solana.signed') throw mismatch()
  return result.signedTransaction
}

const signInResult = (
  requests: SignRequest[],
  results: ExecuteResult[],
  address: string
) => {
  const [request] = requests
  if (request?.kind !== 'solana.signIn') throw mismatch()
  return {
    address,
    signedMessage: toBase64(buildSignInMessage(request.input, address)),
    signature: signatureOf(results[0]),
  }
}

export const toDappResult = (
  method: DappMethod,
  requests: SignRequest[],
  results: ExecuteResult[],
  address: string
): unknown => {
  const [first] = results
  if (method === 'signIn') return signInResult(requests, results, address)
  if (method === 'signMessage') return { signature: signatureOf(first) }
  if (method === 'signTransaction')
    return { signedTransaction: signedOf(first) }
  if (method === 'signAllTransactions')
    return { signedTransactions: results.map(signedOf) }
  if (method === 'signAndSendTransaction') {
    if (first?.kind !== 'solana.submitted') throw mismatch()
    return { signature: first.signature }
  }
  if (method === 'eth_sendTransaction') {
    if (first?.kind !== 'evm.submitted') throw mismatch()
    return first.hash
  }
  if (method === 'personal_sign' || method === 'eth_signTypedData_v4')
    return signatureOf(first)
  throw mismatch()
}
