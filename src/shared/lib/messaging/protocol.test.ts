import { describe, expect, it } from 'vitest'

import {
  parseApprovalMessage,
  parseDappRequest,
  parseSessionMessage,
  parseSessionReply,
  RpcError,
} from './protocol'

describe('protocol', () => {
  it('accepts a valid dApp request', () => {
    const request = {
      id: 'r1',
      chain: 'avalanche',
      method: 'eth_chainId',
      params: [],
    }
    expect(parseDappRequest(request)).toEqual(request)
  })

  it('rejects an unknown method', () => {
    expect(
      parseDappRequest({
        id: 'r1',
        chain: 'solana',
        method: 'eth_sign',
        params: [],
      })
    ).toBeNull()
  })

  it('rejects a non-string id', () => {
    expect(
      parseDappRequest({
        id: 7,
        chain: 'solana',
        method: 'connect',
        params: [],
      })
    ).toBeNull()
  })

  it('rejects an unsupported chain', () => {
    expect(
      parseDappRequest({
        id: 'r1',
        chain: 'ethereum',
        method: 'connect',
        params: [],
      })
    ).toBeNull()
  })

  it('round-trips a session set message', () => {
    expect(parseSessionMessage({ op: 'set', key: [1, 2] })).toEqual({
      op: 'set',
      key: [1, 2],
    })
  })

  it('rejects a session key with non-byte values', () => {
    expect(parseSessionMessage({ op: 'set', key: [256] })).toBeNull()
    expect(parseSessionReply({ key: null })).toEqual({ key: null })
  })

  it('parses approval answers', () => {
    expect(
      parseApprovalMessage({
        op: 'answer',
        id: 'a',
        error: RpcError.userRejected,
      })
    ).toEqual({ op: 'answer', id: 'a', error: RpcError.userRejected })
    expect(parseApprovalMessage({ op: 'drop', id: 'a' })).toBeNull()
  })

  it('pins the user rejected code', () => {
    expect(RpcError.userRejected.code).toBe(4001)
  })
})
