import { agentOrigin } from './agentOrigin'

const read = (value: string | undefined, fallback: string) =>
  value && value.length > 0 ? value : fallback

export const Env = {
  agentApiUrl: agentOrigin(
    import.meta.env.VITE_AGENT_API_URL,
    import.meta.env.DEV
  ),
  solanaRpcUrl: read(
    import.meta.env.VITE_SOLANA_RPC_URL,
    'https://api.mainnet-beta.solana.com'
  ),
  cofferApiUrl: read(
    import.meta.env.VITE_COFFER_API_URL,
    'https://api.coffer.so'
  ),
  avalancheRpcUrl: read(
    import.meta.env.VITE_AVALANCHE_RPC_URL,
    'https://api.avax.network/ext/bc/C/rpc'
  ),
} as const
