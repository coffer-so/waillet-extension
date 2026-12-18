import svgr from 'vite-plugin-svgr'
import { defineConfig } from 'wxt'

const agentApiUrl = process.env.VITE_AGENT_API_URL ?? 'http://127.0.0.1:8787'

const toHostPattern = (url: string) => `${new URL(url).origin}/*`

export default defineConfig({
  srcDir: 'src',
  imports: false,
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'CWallet',
    description: 'Agent wallet for Solana and Avalanche',
    permissions: [
      'storage',
      'alarms',
      'sidePanel',
      'declarativeNetRequestWithHostAccess',
    ],
    host_permissions: [
      toHostPattern(agentApiUrl),
      'https://api.avax.network/*',
      'https://api.coffer.so/*',
      'https://api.mainnet-beta.solana.com/*',
      'https://lite-api.jup.ag/*',
      'https://api.coingecko.com/*',
    ],
    side_panel: { default_path: 'sidepanel.html' },
    web_accessible_resources: [
      {
        resources: ['injected.js'],
        matches: ['<all_urls>'],
        use_dynamic_url: true,
      },
    ],
  },
  hooks: {
    'build:manifestGenerated': (_wxt, manifest) => {
      manifest.action = { default_title: 'CWallet' }
    },
  },
  vite: () => ({
    plugins: [svgr()],
    css: {
      modules: { localsConvention: 'camelCaseOnly' },
      preprocessorOptions: {
        scss: { loadPaths: ['src/shared/assets/styles'] },
      },
    },
  }),
})
