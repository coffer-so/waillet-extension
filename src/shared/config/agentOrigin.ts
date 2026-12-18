export const AGENT_ORIGIN = 'https://waillet-be.coffer.so'

/** Manifest and fetch must agree. Release builds trust only our TLS origin. */
export const agentOrigin = (input: string | undefined, dev: boolean) => {
  const value = input || AGENT_ORIGIN
  if (value === AGENT_ORIGIN) return value
  const url = new URL(value)
  if (
    dev &&
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
    value === url.origin
  )
    return url.origin
  throw new Error('Invalid Waillet agent origin')
}
