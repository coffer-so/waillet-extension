export type LoginMessageParams = {
  address: string
  device: string
  nonce: string
}

export type ChallengeParams = {
  address: string
  device: string
}

export type CreateLoginParams = LoginMessageParams & { signature: string }

export type LoginParams = {
  address: string
  device: string
  sign(bytes: Uint8Array): Promise<Uint8Array>
}
