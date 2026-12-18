import type { SolanaSignInInput } from '@/shared/types/review'

const optionalFields = (input: SolanaSignInInput) => {
  const fields: string[] = []
  if (input.uri) {
    fields.push(`URI: ${input.uri}`)
  }
  if (input.version) {
    fields.push(`Version: ${input.version}`)
  }
  if (input.chainId) {
    fields.push(`Chain ID: ${input.chainId}`)
  }
  if (input.nonce) {
    fields.push(`Nonce: ${input.nonce}`)
  }
  if (input.issuedAt) {
    fields.push(`Issued At: ${input.issuedAt}`)
  }
  if (input.expirationTime) {
    fields.push(`Expiration Time: ${input.expirationTime}`)
  }
  if (input.notBefore) {
    fields.push(`Not Before: ${input.notBefore}`)
  }
  if (input.requestId) {
    fields.push(`Request ID: ${input.requestId}`)
  }
  if (input.resources) {
    fields.push('Resources:')
    for (const resource of input.resources) {
      fields.push(`- ${resource}`)
    }
  }
  return fields
}

export const buildSignInMessage = (
  input: SolanaSignInInput,
  address: string
): string => {
  if (input.address && input.address !== address) {
    throw new Error('Sign-in address does not match the wallet')
  }
  if (!input.domain) {
    throw new Error('Sign-in domain is missing')
  }
  let message = `${input.domain} wants you to sign in with your Solana account:\n${address}`
  if (input.statement) {
    message += `\n\n${input.statement}`
  }
  const fields = optionalFields(input)
  if (fields.length > 0) {
    message += `\n\n${fields.join('\n')}`
  }
  return message
}
