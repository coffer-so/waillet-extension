import { browser } from 'wxt/browser'

const RULE_ID = 1
const RPC_DOMAINS = ['api.mainnet-beta.solana.com']

export const stripRpcOrigin = async () =>
  browser.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [RULE_ID],
    addRules: [
      {
        id: RULE_ID,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [{ header: 'origin', operation: 'remove' }],
        },
        condition: {
          requestDomains: RPC_DOMAINS,
          initiatorDomains: [browser.runtime.id],
          resourceTypes: ['xmlhttprequest', 'other'],
        },
      },
    ],
  })
