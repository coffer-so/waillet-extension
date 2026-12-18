import svgr from 'vite-plugin-svgr'
import { defineConfig } from 'wxt'

import { agentOrigin } from './src/shared/config/agentOrigin'
const agentApiUrl = agentOrigin(
  process.env.VITE_AGENT_API_URL,
  process.argv.includes('dev') ||
    (!process.argv.includes('build') && !process.argv.includes('zip'))
)

const toHostPattern = (url: string) => `${new URL(url).origin}/*`

export default defineConfig({
  srcDir: 'src',
  imports: false,
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Waillet',
    description: 'Agent wallet for Solana and Avalanche',
    permissions: [
      'storage',
      'sidePanel',
      'declarativeNetRequestWithHostAccess',
    ],
    host_permissions: [
      toHostPattern(agentApiUrl),
      'https://api.avax.network/*',
      'https://api.coffer.so/*',
      'https://api.jup.ag/*',
      'https://api.mainnet-beta.solana.com/*',
    ],
    content_security_policy: {
      extension_pages:
        "script-src 'self'; object-src 'none'; img-src 'self'; base-uri 'none'; frame-src 'none'",
    },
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
      manifest.action = { default_title: 'Waillet' }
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
