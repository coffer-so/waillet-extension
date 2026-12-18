export type SessionClient = {
  get(): Promise<number[] | null>
  set(key: number[]): Promise<void>
  touch(): Promise<void>
  clear(): Promise<void>
}

const notImplemented = async (): Promise<never> => {
  throw new Error('not implemented')
}

export const session: SessionClient = {
  get: notImplemented,
  set: notImplemented,
  touch: notImplemented,
  clear: notImplemented,
}
