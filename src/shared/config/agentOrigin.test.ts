import { agentOrigin, AGENT_ORIGIN } from './agentOrigin'
describe('agent trust boundary', () => {
  it('pins production to HTTPS with no fallback to localhost', () => {
    expect(agentOrigin(undefined, false)).toBe('https://waillet-be.coffer.so')
    expect(agentOrigin(AGENT_ORIGIN, false)).toBe(AGENT_ORIGIN)
    expect(agentOrigin('http://127.0.0.1:8787', true)).toBe(
      'http://127.0.0.1:8787'
    )
    expect(() => agentOrigin('http://127.0.0.1:8787', false)).toThrow()
    for (const url of [
      'https://waillet-be.coffer.so.evil.test',
      'http://localhost@evil.test',
      'http://localhost/override',
      'https://waillet-be.coffer.so@evil.test',
    ]) {
      expect(() => agentOrigin(url, false)).toThrow()
      expect(() => agentOrigin(url, true)).toThrow()
    }
  })
})
