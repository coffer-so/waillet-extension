export const QueryKeys = {
  wallet: (address: string) => ['agent', 'wallet', address] as const,
  chatSession: () => ['agent', 'chatSession'] as const,
}
