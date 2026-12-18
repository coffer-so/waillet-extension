const read = (value: string | undefined, fallback: string) =>
  value && value.length > 0 ? value : fallback

export const Env = {
  agentApiUrl: read(
    import.meta.env.VITE_AGENT_API_URL,
    'http://127.0.0.1:8787'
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
