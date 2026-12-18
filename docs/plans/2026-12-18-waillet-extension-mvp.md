# CWallet Extension MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. You implement ONE stream (section 4). Read sections 1–3 fully, then only your stream.

**Goal:** A Chrome MV3 wallet extension (side panel) for Solana mainnet and Avalanche C-Chain. It has an agent chat backed by the CWallet Rust service and connects to dApps through Wallet Standard and EIP-1193/6963. It uses the Coffer frontend's visual language.

**Architecture:** WXT extension with five runtime contexts: injected page script, content relay, background service worker, side panel, and approval popup. The UI follows the Coffer frontend's FSD-style layers (`shared` / `features` / `pages` / `providers`). Chain code lives behind one `ChainAdapter` contract per network. Keys exist only inside a `withKeys` callback in a trusted extension page. Every signature passes through one review sheet that is built from the transaction bytes, never from model text.

**Tech Stack:** current majors, as of 2026-12-18, pinned exact at scaffold time:
- Build: WXT 0.21 (Vite 8) + @wxt-dev/module-react.
- UI: React 19.3, react-router 8 (`createHashRouter`), @tanstack/react-query 5, react-hook-form 7 + zod 4, dayjs, sonner 2, classnames, axios, sass 2.
- Language and tooling: TypeScript 6.0 strict, ESLint 10 + typescript-eslint 8, Vitest 5 + @testing-library/react 16, Playwright 1.66.
- TypeScript stays on 6.0 and does not move to 7.x, because typescript-eslint supports `<6.1`.

Chain libraries:
- Solana: @solana/web3.js 1.99 and @coffer_so/sdk 2.2.0. The SDK's peer dependency is `@solana/web3.js ^1.95`, so web3.js 3.x is not an option until the SDK moves.
- EVM: viem 2.
- Keys and crypto: @scure/bip39, micro-key-producer/slip10, @noble/curves (ed25519), WebCrypto.
- dApp connections: @wallet-standard/base and @solana/wallet-standard-features.

Tests run on Vitest (jsdom for UI) and Playwright for the extension smoke test.

**Spec:**
- `coffer-so/waillet-backend` RESEARCH.md §1–13 on main (§13 = dApp connections + viem).
- Backend API: README.md on branch `feature/chrome-mainnet`.
- Repo: `coffer-so/waillet-extension`. Brain notes: `cwallet-extension-salmon-code-map`, `cwallet-extension-mvp-plan`.
- Look: live app.coffer.so plus `coffer-so/frontend` tokens and `CLAUDE.md` design rules at `bdd3eda4` (branch dev); `frontend/design/screens` are outdated.

## Global Constraints

**Networks and backend**
- Networks: Solana `solana:mainnet` (genesis `5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d`) and Avalanche C-Chain chain ID `43114` (`0xa86a`). No devnet, no X/P-Chain. Check the chain ID on every EVM signing path.
- Derivation from one BIP39 English mnemonic: Solana SLIP-10 Ed25519 `m/44'/501'/0'/0'`, EVM secp256k1 `m/44'/60'/0'/0/0`.
- Backend base URL comes from `VITE_AGENT_API_URL`, default `http://127.0.0.1:8787`. The API is `/v1/challenge`, `/v1/login`, `/v1/wallet`, `/v1/chat`, `/v1/reset`. The JWT lives 15 min and is kept in memory only.
- Login message: exact UTF-8, LF separators, no final newline:
  ```
  CWallet login v1
  Network: solana:mainnet
  Audience: cwallet-agent
  Address: <address>
  Device: <device>
  Nonce: <nonce>
  ```
- The device ID is a lowercase UUIDv4, generated once per installation and stored in `chrome.storage.local` as `deviceId`.

**Custody and signing**
- Lock after 60 s of inactivity. Enforce expiry on every key access, and again immediately before signing, even if timers stall.
- No automatic approvals. One explicit **Sign** per transaction, including each item of a batch.
- Never sign arbitrary bytes from the backend. The device alone submits signed transactions.
- Vault encryption: WebCrypto PBKDF2-SHA256, 600 000 iterations, 16-byte random salt, AES-GCM-256 with a 12-byte random IV. AAD is `cwallet-vault-v1`. Only ciphertext goes into `chrome.storage.local`. Set `storage.local` access level to `TRUSTED_CONTEXTS` at background start.
- dApp grants are keyed by (chain, origin) and bound to the approving address. A chain or account switch revokes them.
- dApp rules:
  - Opaque or `null` origins are refused.
  - Unknown methods get the fixed error `Unsupported method`.
  - A closed approval window means rejection, followed by a 30 s cooldown for that origin and tab.
  - `eth_sign` is refused. `wallet_switchEthereumChain` only accepts `0xa86a`. `wallet_addEthereumChain` is refused.
- Agent and dApp requests share one review sheet. The agent cannot answer a dApp request.

**Code rules** (Coffer frontend conventions, enforced in review)
- No comments in code: no JSDoc, no banners. Explanations go to the PR or the brain.
- Destructure props in the component body: `const C = (props: Props) => { const { a } = props }`.
- One component per folder (`Name/Name.tsx`, `Name.module.scss`, `index.ts`). Children go in `components/`. Single-consumer helpers stay private in the consumer, or in its `lib/`.
- `lib/` stays flat: one exported unit per file, no category subfolders. `shared/` only takes code with two or more consumers. The exception is the API layer, which always lives in `shared/api`.
- Dictionaries are named `XxxDictionary` and written `as const satisfies Record<...>`. No nested ternaries for copy.
- Styles: SCSS Modules with `camelCaseOnly`, one module import per component, new code uses CSS custom properties (`--space-*`, `--radius-*`, `--text-*`, theme tokens), and no hex values in modules. Buttons are always the stock `Button` (`sm`/`md`/`lg`, `primary`/`secondary`/`positive`/`negative`), never resized.
- Forms use react-hook-form + zod (`lib/<name>Schema.ts`). Dates use dayjs. All UI copy is English and comes from `XxxDictionary` constants.
- Frontend conventions: arrow functions only, one React component per `.tsx` file, and custom hooks return `{ data, loading, error }`. Every text field renders `shared/ui/Input`.
- Prettier: `semi: false`, `singleQuote: true`, `trailingComma: es5`, `tabWidth: 2`. ESLint flat config copied from the frontend plus the boundary rules in §1.3.

**Git**
- Branches are `feature/ext-<stream>`. Commits are English conventional (`feat:`, `fix(scope):`, `chore:`), with no AI attribution and no Co-Authored-By.
- Nothing is pushed until the lead merges and the owner tests.

## Review Focus

1. **The service worker is evicted while a dApp approval is open.** The page must receive a rejection, and the popup shows "Request expired" with no Sign button (test in F4).
2. **The auto-lock fires while the review sheet is open.** Sign must fail closed with `LockedError` and show Unlock. No signature may come from a key cached in React state (test in B3 and H2).
3. **The active chain or account changes while a review is pending.** The pending agent proposal is discarded, dApp grants are revoked, and the open popup is rejected (tests in H2 and F4).
4. **The review goes stale.** This covers a Solana blockhash that expired, an EVM nonce or fee that changed, or a review older than 60 s. The wallet re-reviews and never silently re-signs. After submission with a timeout, it keeps the original signature or hash (tests in C3 and D3).
5. **RPC or backend is unavailable.** Balances render "Unavailable", never `0`. A 401 triggers one re-login. A 409 reloads the chat session. A 429 shows the quota message (tests in C1, D1 and E2).

---

## 1. Architecture

### 1.1 Runtime contexts

```
┌──────────────────────────── web page ────────────────────────────┐
│ entrypoints/injected  window.cwallet (Wallet Standard, solana)    │
│                       EIP-1193 provider + EIP-6963 announce (avax)│
│        │ CustomEvent cwallet:page ↔ cwallet:content               │
│ entrypoints/content   relay only, no storage, no keys             │
└────────┼──────────────────────────────────────────────────────────┘
         │ runtime.sendMessage  (channel: cwallet:dapp)
┌────────▼──────── entrypoints/background (service worker) ─────────┐
│ dApp router · grants · pending dApp requests · approval windows  │
│ session stash: vault AES key bytes + lastActivity (memory only)  │
│ lock alarm · side panel on action click                          │
│ imports: wxt, shared/lib/messaging, shared/types ONLY            │
└────────┬───────────────────────────────────────┬──────────────────┘
  cwallet:session / cwallet:approval        windows.create(popup.html#/approve/<id>)
┌────────▼──────── sidepanel (main app) ┐  ┌─────▼─── popup (dApp approvals) ─┐
│ onboarding · unlock · home+chat ·      │  │ connect / sign review             │
│ settings · review sheet for agent      │  │ same providers, same review sheet │
└────────────────────────────────────────┘  └───────────────────────────────────┘
          both pages: withKeys() → vault decrypt → derive → sign → zero
```

Rules:
- **Injected and content** never import React, chain libraries, or storage. The injected bundle defines no `Buffer` or `process` globals.
- **The background** never imports React, viem, web3.js, the SDK, or `shared/chains`. MV3 evicts it, and losing pending state is acceptable: requests are rejected, never replayed.
- **Private keys** exist only inside `withKeys(run)` in a trusted extension page and are zeroed afterwards. The background holds only the vault AES key bytes, with a 60 s idle TTL.

### 1.2 Source layout

This mirrors `coffer-so/frontend/src`. Extension-only folders are marked ★.

```
cwallet/
├─ wxt.config.ts                 manifest, vite (svgr, scss includePaths, camelCaseOnly, alias @)
├─ eslint.config.js  .prettierrc  tsconfig.json  vitest.config.ts
├─ docs/plans/ · docs/ui-kit.md (kit ledger for the future shared UI lib)
├─ e2e/                          ★ Playwright MV3 smoke
└─ src/
   ├─ entrypoints/               ★ thin WXT entrypoints
   │  ├─ background/index.ts + lib/  (router.ts, grants.ts, approvalWindows.ts, sessionStash.ts, cooldown.ts)
   │  ├─ content/index.ts
   │  ├─ injected/index.ts + lib/    (solanaWallet.ts, eip1193Provider.ts, eip6963.ts, bridge.ts)
   │  ├─ sidepanel/index.html, main.tsx, App.tsx, router.tsx
   │  └─ popup/index.html, main.tsx, App.tsx, router.tsx
   ├─ providers/                 QueryProvider, SessionProvider, NetworkProvider, AgentProvider, ModalProvider
   ├─ pages/
   │  ├─ Onboarding/             Welcome, CreateWallet, BackupCheck, ImportWallet, SetPassword (components/)
   │  ├─ Unlock/
   │  ├─ Home/                   Home.tsx + components/{HomeHeader, Balances, Chat}
   │  ├─ Settings/               components/{ConnectedSites, ResetWallet}
   │  └─ Approval/               popup: ConnectApproval, SignApproval (components/)
   ├─ features/
   │  └─ ActionReview/           ReviewSheet + hooks/{useReview,useExecute}  (consumers: Home/Chat, Approval)
   └─ shared/
      ├─ ui/                     wallet kit (section 2)
      ├─ assets/{styles,fonts,icons}
      ├─ api/                    instances/agent.ts, queries/{auth,wallet,chat}/{index,types,hooks}.ts, routes.ts, queryKeys.ts
      ├─ chains/                 ★ like frontend's shared/protocol: the only place chain libs are imported
      │  ├─ index.ts             getChainAdapter(chain)
      │  ├─ solana/              rpc, balances, simulation, review, transferPlan, cofferSwap, sign, submit, confirm, adapter, constants, types
      │  └─ avalanche/           client, balances, decode, review, aave, transfer, sign, submit, confirm, adapter, constants, types
      ├─ lib/                    ★ self-contained modules (like frontend's shared/lib)
      │  ├─ keyring/             mnemonic.ts, derive.ts
      │  ├─ vault/               crypto.ts, store.ts
      │  ├─ session/             client.ts (talks to background stash), withKeys.ts
      │  └─ messaging/           protocol.ts, channels.ts, rpcErrors.ts
      ├─ types/                  chain.ts, review.ts, dapp.ts, agent.ts
      ├─ hooks/                  useTheme, useClipboard, useChromeStorage
      ├─ constants/              routes.ts, tokens.ts, links.ts
      ├─ config/                 env.ts, chains.ts
      └─ utils/                  format.ts, amount.ts, address.ts
   test-utils/                   fakes.ts (FakeChainAdapter, fakeSession, fakeAgentApi)
```

Tests sit next to the module as `X.test.ts(x)`, so every stream owns its own tests.

### 1.3 Import boundaries (ESLint `no-restricted-imports`, set up in T0.1)

| Zone | May import | Must not import |
|---|---|---|
| `src/entrypoints/background/**` | `wxt/*`, `@/shared/lib/messaging/**`, `@/shared/types/**`, own `lib/` | react, viem, `@solana/*`, `@coffer_so/*`, `@/shared/chains/**`, `@/shared/ui/**` |
| `src/entrypoints/injected/**`, `content/**` | `@wallet-standard/*`, `@solana/wallet-standard-features`, messaging, types | react, viem, `@solana/web3.js`, `@coffer_so/*`, storage APIs |
| anywhere except `src/shared/chains/solana/**` | — | `@solana/web3.js`, `@coffer_so/sdk` |
| anywhere except `src/shared/chains/avalanche/**` | — | `viem` (type-only `import type` allowed in `shared/types`) |
| `src/shared/{lib,chains,types,api}/**` | — | react (except `shared/api/queries/*/hooks.ts`) |

### 1.4 Flows

**Agent action (side panel)**
1. Chat sends `POST /v1/chat {session, message, chain, evm_address?}` and receives `{answer, plan?, action?}`.
2. Requests are built in one of three ways:
   - `plan` (Solana transfer): `solana.verifyTransferPlan(plan, owner)` → `SignRequest{kind:'solana.transaction', submit:true}`.
   - `action` family plus the original message: `parseCommand(message, action)` → `ActionIntent` → `adapter.buildAction(intent, owner)` → `SignRequest[]`.
   - Unsupported family or grammar: a chat notice saying the action is not supported in this version. Nothing is built.
3. `ReviewSheet` runs `adapter.review(request)` → the user presses Sign → `withKeys(keys => adapter.execute(request, keys))` → `adapter.confirm(result)` → status goes back to the chat.

**dApp request (popup)**
1. The page calls the provider → injected → CustomEvent → content → `cwallet:dapp` → background router.
2. The background validates the origin, method and grant, stores the `PendingDappRequest`, and opens `popup.html#/approve/<id>`.
3. The popup reads the request (`cwallet:approval {op:'get', id}`), maps it to a `SignRequest`, and shows `ReviewSheet` (or `ConnectApproval`).
4. The popup answers `{op:'answer', id, result|error}`. The background replies to the page and closes the window.

**Unlock and session**
1. `unlock(password)` → PBKDF2 → AES key → decrypt test → `session.set(keyBytes)` in the background.
2. `withKeys(run)` → `session.get()`, which throws `LockedError` after expiry → decrypt mnemonic → `deriveKeys` → `run` → zero the buffers.
3. UI interaction calls `session.touch()`, throttled to 5 s. The alarm and on-access check clear the key 60 s after the last touch.

### 1.5 Contracts (written in T0.2, frozen afterwards; changes go through the lead)

`src/shared/types/chain.ts`
```ts
export type ChainId = 'solana' | 'avalanche'
export type EvmAddress = `0x${string}`
export type WalletAddresses = { solana: string; avalanche: EvmAddress }
export type TokenRef = { chain: ChainId; id: string; symbol: string; decimals: number }
export type TokenBalance = TokenRef & { raw: bigint }
export type BalancesResult =
  | { status: 'ok'; balances: TokenBalance[] }
  | { status: 'unavailable'; reason: string }
export type DerivedKeys = {
  solana: { address: string; secretKey: Uint8Array }
  avalanche: { address: EvmAddress; privateKey: Uint8Array }
}
```

`src/shared/types/review.ts`
```ts
export type RequestSource =
  | { type: 'agent'; chatSession: string }
  | { type: 'dapp'; origin: string; requestId: string }
export type SignRequest =
  | { kind: 'solana.transaction'; source: RequestSource; transaction: string; submit: boolean }
  | { kind: 'solana.message'; source: RequestSource; message: string }
  | { kind: 'solana.signIn'; source: RequestSource; input: SolanaSignInInput }
  | { kind: 'evm.transaction'; source: RequestSource; transaction: EvmTransactionRequest }
  | { kind: 'evm.typedData'; source: RequestSource; typedData: string }
  | { kind: 'evm.personalSign'; source: RequestSource; message: EvmAddress }
export type EvmTransactionRequest = { to: EvmAddress; data?: EvmAddress; value?: string; gas?: string; nonce?: number }
export type Effect =
  | { type: 'balance'; token: TokenRef; delta: bigint }
  | { type: 'approval'; token: TokenRef; spender: string; amount: bigint | 'unlimited' }
export type WarningCode =
  | 'unlimitedApproval' | 'permitSignature' | 'unknownProgram' | 'unknownContract'
  | 'wouldFail' | 'insufficientGas' | 'staleReview' | 'transferHook'
export type ReviewStatus = 'ok' | 'wouldFail' | 'undetermined'
export type Review = {
  request: SignRequest
  status: ReviewStatus
  effects: Effect[]
  warnings: WarningCode[]
  fee: TokenBalance | null
  counterparty: string | null
  undeterminedReason: string | null
  reviewedAt: number
}
export type ExecuteResult =
  | { kind: 'solana.submitted'; signature: string }
  | { kind: 'solana.signed'; signedTransaction: string }
  | { kind: 'evm.submitted'; hash: EvmAddress }
  | { kind: 'signature'; signature: string }
export type Confirmation = 'confirmed' | 'failed' | 'unknown'
export type ActionIntent =
  | { family: 'coffer'; op: 'swap'; amount: string; tokenIn: string; tokenOut: string; slippageBps: number }
  | { family: 'avalanche'; op: 'aaveSupply' | 'aaveWithdraw'; amount: string; token: 'USDC' }
  | { family: 'avalanche'; op: 'transfer'; amount: string; token: 'AVAX' | 'USDC'; to: EvmAddress }
export type ChainAdapter = {
  chain: ChainId
  getBalances(address: string): Promise<BalancesResult>
  buildAction(intent: ActionIntent, owner: string): Promise<SignRequest[]>
  review(request: SignRequest, owner: string): Promise<Review>
  execute(request: SignRequest, keys: DerivedKeys): Promise<ExecuteResult>
  confirm(result: ExecuteResult): Promise<Confirmation>
}
export const REVIEW_TTL_MS = 60_000
```
`SolanaSignInInput` re-exports the Wallet Standard type. The amounts in `ActionIntent` are UI decimal strings, and adapters convert them with integer math.

`src/shared/lib/messaging/protocol.ts`
```ts
export const Channel = {
  page: 'cwallet:page', content: 'cwallet:content',
  dapp: 'cwallet:dapp', approval: 'cwallet:approval', session: 'cwallet:session',
} as const
export type DappMethod =
  | 'connect' | 'disconnect' | 'signIn' | 'signMessage' | 'signTransaction'
  | 'signAllTransactions' | 'signAndSendTransaction'
  | 'eth_requestAccounts' | 'eth_accounts' | 'eth_chainId' | 'eth_sendTransaction'
  | 'personal_sign' | 'eth_signTypedData_v4' | 'wallet_switchEthereumChain'
export type DappRequest = { id: string; chain: ChainId; method: DappMethod; params: unknown }
export type DappResponse = { id: string; result?: unknown; error?: { code: number; message: string } }
export type PendingDappRequest = DappRequest & { origin: string; tabId: number | null; address: string; createdAt: number }
export type SessionMessage = { op: 'get' } | { op: 'set'; key: number[] } | { op: 'touch' } | { op: 'clear' }
export type SessionReply = { key: number[] | null }
export type ApprovalMessage =
  | { op: 'get'; id: string }
  | { op: 'answer'; id: string; result?: unknown; error?: DappResponse['error'] }
export type Grant = { chain: ChainId; origin: string; address: string; grantedAt: number }
export const RpcError = {
  userRejected: { code: 4001, message: 'User rejected the request' },
  unauthorized: { code: 4100, message: 'Not connected' },
  unsupported: { code: 4200, message: 'Unsupported method' },
  chainNotAllowed: { code: 4902, message: 'Chain not supported' },
  expired: { code: 4900, message: 'Request expired' },
} as const
```
Each message type has a zod schema, `parseX(value): X | null`, in `protocol.ts`. Every receiver parses before acting.

`src/shared/lib/session/withKeys.ts`: `withKeys<T>(run: (keys: DerivedKeys) => Promise<T>): Promise<T>` throws `LockedError`.

`src/shared/lib/errors.ts`: `LockedError`, `StaleReviewError`, `ChainNotAllowedError`, `UserRejectedError`. These are shared by every stream. Errors used by one module (`WrongPasswordError`, `PlanMismatchError`, `UnknownTokenError`, `NoRouteError`, `InsufficientBalanceError`, `AuthRequiredError`, `ChatConflictError`, `QuotaError`) stay private to their module file.

`src/shared/types/agent.ts`: mirrors the backend:
```ts
export type ChatFamily = 'coffer' | 'jupiter' | 'kamino' | 'avalanche'
export type TransferPlan = {
  id: string; network: 'mainnet'; sender: string; recipient: string; amount: string
  decimals: number; mint: string | null; source: string | null; destination: string | null
  fee: string; message: string; lastValidBlockHeight: number
}
export type ChatReply = { session: string; answer: string; plan: TransferPlan | null; action: ChatFamily | null }
export type LoginReply = { token: string; session: string; history: [string, string][] }
export type WalletReply = { network: 'mainnet'; address: string; assets: { symbol: string; mint: string | null; amount: string; decimals: number; program: 'native' | 'spl' | 'token2022' }[] }
```

---

## 2. Product look and UI kit

**References.** The look comes from:
- the live app.coffer.so at phone width, which is the authority;
- the current tokens in `frontend/src/shared/assets/styles/main.scss`;
- the "Key Design Rules" in `frontend/CLAUDE.md`.

`frontend/design/screens/*` are outdated pre-redesign exports, so ignore them. The frontend `shared/ui` folder carries leftovers. Do not port it wholesale: read a frontend component only to take exact metrics, then write the wallet kit fresh, small and clean. Keep frontend component names where the concept is the same, so the two kits can merge into one UI library later. Record every kit component in `docs/ui-kit.md` with its API, the design decision it implements, and the frontend reference.

### 2.1 Design decisions (current app)

**Themes**

There are two themes and nothing else. Every token is defined in both blocks, and there are no per-component light overrides.

| Token | Light "White Gold" (default) | Dark "Dark Gold" |
|---|---|---|
| Page | `#F2F2E9` | `#0C0B09` |
| Card | `#FFFFFF` | `#1E1C18` |
| Panel | `#FFFFFF` | `#151411` |
| Field | `#F7F5EE` | `#22211B` |
| Control fill | `#E3E1D3` | `#1E1C17` |
| Text | `#2B2B2A` | `#E9E5DC` |
| Text secondary | `#6E6A62` | `#9E988A` |
| Text muted | `#8A857C` | `#7C7360` |

- Accent gold is `#F1D795` (hover `#E6C86E`) in both themes, with dark text `#2B2B2A` on it. Gold used as text is always `--accent-link`: `#8A6A16` light, `#F1D795` dark.
- Positive `#16A34A`, negative `#E5484D`, warning `#FBBF24`, error `#EF4444`.
- Borders are hairlines at 6–8 % alpha. Shadows keep their geometry and are coloured with `rgba(var(--shadow-rgb), a)`.

**Typography**
- Gambetta (serif, 500, zero tracking) is used only for page titles and big numbers: the total balance, the hero amount of a review, and positive or negative deltas such as `+3.31%`.
- General Sans is used for everything else, addresses included. There is no monospace face.
- Scale: title 24/29, subhead 20/24, body 16/20, small 14/18, caption 12/15, micro 10/12.
- Column and section labels are UPPERCASE caption in `--text-secondary`.

**Scale.** `--space` 2/4/6/8/10/12/16/24. `--radius` 6/8/12/16/20/24/pill.

**Header**
- A floating capsule (`--radius-2xl`, hairline border) sits on the page background.
- Left: the logo mark with a menu chevron.
- Right: a round 40 px theme toggle (card fill, gold icon), then the gold pill CTA with a wallet icon. When connected, the CTA becomes the address pill.
- In the wallet, the header holds: logo · network switch · address pill. The theme toggle moves to Settings.

**Page head.** A Gambetta title, a one-line secondary subtitle, and inline stats ("TVL **$59.78K** │ 24h Volume **$15.65K**"): muted label, bold value, separated by a vertical hairline.

**Lists**
- Rows are flat and sit on the page background, not in cards. Each row has:
  - a 40 px rounded-square avatar or token icon;
  - a title (`$TICKER`, with an optional soft-gold pill badge such as `RWA`) and a muted subtitle;
  - right-aligned values: the primary metric in `--accent-link`, the secondary value in the text colour;
  - an optional trailing gold `+` icon action.
- A list toolbar is a rounded strip on card fill. It holds text filter tabs (the active one underlined) and sortable uppercase column labels with a chevron.

**Bottom chrome**
- A floating frosted capsule tab bar: icon over label, with the active item on a soft-gold pill.
- The page's main action docks right above it, full width. An example is the green `positive` "Buy" button, or a search pill.
- In the wallet, the chat composer docks there, and the review sheet docks Sign/Reject the same way.

**Buttons**
- Pill shape, weight 500, horizontal padding 40 px.
- Sizes: `sm` 36 px (radius 10, 13 px), `md` 42 px (14 px), `lg` 50 px (16 px).
- Variants:
  - `primary`: gold with dark text and a soft glow;
  - `secondary`: soft gold, frosted;
  - `positive`: green;
  - `negative`: red.
- Hover lifts by 1 px. Disabled is 40 % opacity.

**Controls**
- Segmented tabs: a control-fill track with 3 px padding and radius 14, plus a sliding gold indicator with radius 11. Tabs are 36 px, 13 px/600.
- Inputs are 36–42 px on field fill.
- Icon buttons are round on card fill, with the gold icon.

**Surfaces**
- Content cards use `surface-card` (panel fill, hairline, `--radius-lg`, no shadow).
- Menus use `dropdown-surface` (opaque).
- Tooltips and bubbles are frosted cards.
- The page has a faint dot grid. It is optional in the wallet; leave it out for the MVP.

**Modals.** In the side panel every modal is a bottom sheet: `--bg-overlay` backdrop, `--radius-2xl` top corners, `--shadow-modal`, 220 ms exit.

**Hierarchy.** Supporting data reads as metadata (secondary or muted, caption or small) and never outweighs amounts and inputs. Per-asset identity colours (token icons, data series) are data, not theme tokens.

### 2.2 Copied verbatim

Only these are copied:
- `_variables.scss`;
- `_mixins.scss`, trimmed to `surface-card`, `dropdown-surface`, `tool-button`, `header-control`, `input-base`, `button-reset`, `badge`, `hover`, `type`, `type-display` and `center-content`;
- from `main.scss`: the `@font-face` rules, the `:root` scale tokens, both theme blocks and the base reset;
- the font files (Gambetta, General Sans woff2), bundled because the CSP allows no remote fonts;
- the icon SVGs that the kit uses.

Nothing from frontend components is copied as files.

### 2.3 Wallet kit (`src/shared/ui`, written fresh)

| Component | What it is | Frontend reference for metrics |
|---|---|---|
| Button | 4 variants × 3 sizes, `loading`, polymorphic `as` | `ui/Button` |
| IconActionButton | round icon control, gold icon | `ui/IconActionButton`, mixin `header-control` |
| Input | the only text field primitive; `inputMode="decimal"` turns a comma into a dot before `onChange`; takes `ref` as a plain prop (React 19, no `forwardRef`) | `ui/Input` |
| InputField | label + Input + hint/error | `ui/InputField` |
| Tabs | segmented control with sliding indicator | `ui/Tabs` |
| FilterTabs | underlined text tabs for list toolbars | Explore toolbar |
| Panel | surface card with optional heading | `ui/Panel`, mixin `surface-card` |
| ListRow | avatar · title/subtitle · right values · trailing action | Explore pool row |
| SummaryList | label/value rows for review and details | `ui/SummaryList` |
| Modal + `providers/ModalProvider` | bottom sheet, one at a time, `openModal(Component, props)`, overlay/Escape close, 220 ms exit | `ui/Modal`, `providers/ModalProvider` (no URL sync, no registry) |
| Dropdown | menu on `dropdown-surface`, anchored under its trigger with plain absolute positioning | `ui/Dropdown` |
| Badge | soft tinted pill (`gold`, `positive`, `negative`, `warning`) | RWA badge |
| TokenIcon | round icon with a first-letter fallback | `ui/TokenIcon` |
| CopyableAddress | `XXXX…XXXX` + copy | `ui/CopyableAddress` |
| Skeleton, Spinner, Switch, EmptyState | as named | same names |
| Toast | sonner, themed with tokens | `ui/Toast` |

The side panel is 360–420 px wide, which is the frontend's phone layout. Use the frontend's ≤549 px values as the only layout and add no breakpoints.

## 3. Parallel execution

### 3.1 Waves

```
Wave 0 (lead, 1 session)      T0.1 scaffold+tooling → T0.2 contracts+fakes        → tag foundation
Wave 1 (6 parallel sessions)  A UI kit │ B keys/vault/session │ C Solana │ D Avalanche │ E agent API │ F dApp bridge
Wave 2 (3 parallel sessions)  G pages (onboarding/unlock/home/settings) │ H review+chat+approval │ C5/D4 action builders
                              G and H start once A2 is merged; until B–F land they run on test-utils/fakes
Wave 3 (lead)                 I1 integration wiring → I2 Playwright smoke → whole-branch review
```

### 3.2 Streams

| Stream | Owns (only these paths) | Consumes | Branch / worktree |
|---|---|---|---|
| A UI kit | `src/shared/ui/**`, `src/shared/assets/**`, `src/shared/hooks/{useTheme,useClipboard}.ts`, `src/shared/utils/format.ts`, `src/providers/ModalProvider/**`, `src/pages/Kit/**`, `docs/ui-kit.md` | T0.1 | `feature/ext-ui` · `cube/waillet-extension-ui` |
| B Keys & session | `src/shared/lib/{keyring,vault,session}/**`, `src/entrypoints/background/lib/sessionStash.ts` | T0.2 | `feature/ext-keys` · `cube/waillet-extension-keys` |
| C Solana | `src/shared/chains/solana/**` | T0.2 | `feature/ext-solana` · `cube/waillet-extension-solana` |
| D Avalanche | `src/shared/chains/avalanche/**` | T0.2 | `feature/ext-avalanche` · `cube/waillet-extension-avalanche` |
| E Agent API | `src/shared/api/**`, `src/providers/AgentProvider/**` | T0.2 | `feature/ext-agent-api` · `cube/waillet-extension-agent-api` |
| F dApp bridge | `src/entrypoints/{injected,content}/**`, `src/entrypoints/background/{index.ts,lib/**}` except `sessionStash.ts` | T0.2 | `feature/ext-dapp` · `cube/waillet-extension-dapp` |
| G Pages | `src/pages/{Onboarding,Unlock,Settings}/**`, `src/pages/Home/**` except `components/Chat/**`, `src/providers/{SessionProvider,NetworkProvider,QueryProvider}/**`, `src/entrypoints/sidepanel/**` | A, T0.2 fakes | `feature/ext-pages` · `cube/waillet-extension-pages` |
| H Review & chat | `src/features/ActionReview/**`, `src/pages/Home/components/Chat/**`, `src/pages/Approval/**`, `src/entrypoints/popup/**` | A, T0.2 fakes | `feature/ext-review` · `cube/waillet-extension-review` |

Rules for every stream session:
- Edit only your owned paths. `package.json`, `wxt.config.ts`, the ESLint/TS configs and `src/shared/types/**` are frozen after Wave 0. If you need a dependency or a contract change, stop and ask the lead in the session; do not edit them.
- Branch from the `foundation` tag. Commit locally on your branch. Do not push, rebase others or merge.
- Before handing back, run `npm run typecheck && npm run lint && npm test` for your paths. Ignore type errors outside your zone and list them in the hand-back.
- Hand back: branch, head SHA, the test command output, deviations from the contracts (none expected), and open questions.

### 3.3 Session brief template

```
You implement Stream <X> of docs/plans/2026-12-18-cwallet-extension-mvp.md in /Users/fiezzyy/Documents/Work/cube/waillet-extension-<short>
(branch feature/ext-<short>, created from tag foundation). Read sections 1–3 and your stream in section 4.
Edit only the paths your stream owns. Contracts in src/shared/types and src/shared/lib/messaging/protocol.ts are frozen.
Follow Global Constraints (no code comments, props destructured in body, flat lib, SCSS modules + tokens).
TDD: write the listed tests first, see them fail, implement, see them pass. Commit per task with feat:/fix(scope): messages, no attribution, do not push.
Finish with: branch, head SHA, `npm run typecheck && npm run lint && npm test` output, deviations, questions.
```

### 3.4 Merge order (lead)

`foundation` → A → B → E → C → D → F (rebase each on the integration branch `feature/ext-mvp`, run the full test suite after each merge) → G → H → C5/D4 → I1 → I2. Fakes stay in `src/test-utils` for unit tests. The production wiring in I1 replaces them with the real modules.

---

## 4. Tasks

### Wave 0 — Foundation (lead)

#### T0.1 Scaffold and tooling

**Files:** create `package.json`, `wxt.config.ts`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `src/entrypoints/{background/index.ts,content/index.ts,injected/index.ts,sidepanel/{index.html,main.tsx},popup/{index.html,main.tsx}}`, `.env.example`, `README.md`.

- [ ] Init the WXT React template in `cube/waillet-extension` (repo `coffer-so/waillet-extension`). Set `srcDir: 'src'`, alias `@ → src`, Vite `css.modules.localsConvention: 'camelCaseOnly'`, `preprocessorOptions.scss.includePaths: ['src/shared/assets/styles']`, plugin `vite-plugin-svgr`.
- [ ] Manifest:
  - `permissions: ['storage','alarms','sidePanel']`;
  - `host_permissions` covering the agent API origin, `https://solana-rpc.publicnode.com/*` and `https://api.avax.network/*`;
  - `side_panel.default_path` set to the side panel page;
  - no `action.default_popup` (delete it in `build:manifestGenerated`);
  - `web_accessible_resources: [{ resources: ['injected.js'], matches: ['<all_urls>'], use_dynamic_url: true }]`;
  - `content_scripts` matching `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` at `document_start`.
- [ ] Install every dependency of the Tech Stack line in one go, pinned exact, plus devDeps (vitest, jsdom, @testing-library/react, @playwright/test, eslint 10 flat config with typescript-eslint, eslint-plugin-react, eslint-plugin-react-hooks 7, eslint-plugin-import-x; rule set as in `frontend/eslint.config.js`). Use React 19 idioms: `ref` as a prop, `<Context value>` instead of `<Context.Provider>`, and no `forwardRef` or `defaultProps`.
- [ ] Copy the frontend `.prettierrc` and ESLint config (react, react-hooks, import-x order, `react/jsx-sort-props`). Add the §1.3 boundary rules, plus one exception: `viem/accounts` may be imported in `src/shared/lib/keyring/**` (EVM address derivation).
- [ ] Scripts: `dev`, `build`, `zip`, `typecheck` (`wxt prepare && tsc --noEmit`), `lint`, `test` (vitest run), `e2e`.
- [ ] Verify: `npm run build` produces `.output/chrome-mv3`, and loading it unpacked opens an empty side panel on the toolbar click. `npm run lint` passes on the stubs.
- [ ] Commit `chore: scaffold WXT extension with frontend tooling`.

#### T0.2 Contracts, messaging protocol and fakes

**Files:** create `src/shared/types/{chain,review,agent,dapp}.ts`, `src/shared/lib/messaging/{protocol,channels}.ts`, `src/shared/lib/errors.ts`, `src/shared/config/{env,chains}.ts`, `src/shared/constants/{routes,tokens}.ts`, `src/test-utils/fakes.ts`, plus the cross-stream stubs below. Test: `src/shared/lib/messaging/protocol.test.ts`.

- [ ] Write the types exactly as in §1.5.
- [ ] `config/chains.ts`: `ChainDictionary` (`as const satisfies Record<ChainId, ChainMeta>`) with label, `rpcUrl` (from env), explorer base (`https://solscan.io/tx/`, `https://snowtrace.io/tx/`), native token `TokenRef`, and for Solana `genesisHash`, for Avalanche `chainId: 43114`.
- [ ] `constants/tokens.ts` pins:
  - Solana: USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`, wSOL `So11111111111111111111111111111111111111112`;
  - Avalanche: USDC `0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E`, WAVAX `0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7`, Aave V3 Pool `0x794a61358D6845594F94dc1DB02A252b5b4814aD`.
- [ ] `constants/routes.ts` defines `AppRoutes`: `/onboarding`, `/onboarding/create`, `/onboarding/backup`, `/onboarding/import`, `/onboarding/password`, `/unlock`, `/`, `/settings`, `/approve/:requestId`.
- [ ] Protocol tests:
  - `parseDappRequest` accepts a valid `{id, chain:'avalanche', method:'eth_chainId', params:[]}`;
  - it returns `null` for an unknown method, for a non-string id, and for `chain:'ethereum'`;
  - `parseSessionMessage({op:'set', key:[1,2]})` round-trips;
  - `RpcError.userRejected.code === 4001`.
- [ ] `test-utils/fakes.ts` provides:
  - `createFakeAdapter(chain, overrides?)`, which returns a `ChainAdapter` with canned balances, a review `{status:'ok', effects:[balance -1 USDC]}` and execute → `solana.submitted 'fakeSig'` or `evm.submitted '0xfake'`;
  - `fakeKeys: DerivedKeys` built from the vector in B1;
  - `createFakeAgentApi()`.
- [ ] Cross-stream stubs, so that parallel worktrees compile. Each stub has the final signature and the body `throw new Error('not implemented')`; the named stream replaces the body:

  | Stub | Signature | Owner |
  |---|---|---|
  | `src/shared/lib/session/withKeys.ts` | `withKeys<T>(run: (keys: DerivedKeys) => Promise<T>): Promise<T>` | B3 |
  | `src/shared/lib/session/client.ts` | `session: { get(): Promise<number[] \| null>; set(key: number[]): Promise<void>; touch(): Promise<void>; clear(): Promise<void> }` | B3 |
  | `src/entrypoints/background/lib/sessionStash.ts` | `createSessionStash(now: () => number, idleMs?: number): { handle(msg: SessionMessage): SessionReply }` | B3 |
  | `src/shared/lib/vault/store.ts` | `readVault(): Promise<LockedVault \| null>; writeVault(v: LockedVault): Promise<void>; clearVault(): Promise<void>` | B2 |
  | `src/shared/chains/solana/adapter.ts`, `src/shared/chains/avalanche/adapter.ts` | `solanaAdapter: ChainAdapter`, `avalancheAdapter: ChainAdapter` | C3, D3 |
  | `src/shared/chains/index.ts` (final, lead-owned) | `getChainAdapter(chain: ChainId): ChainAdapter` | lead |
  | `src/pages/Home/components/Chat/{Chat.tsx,index.ts}` | `Chat = () => null` | H2 |
  | `src/providers/AgentProvider/{AgentProvider.tsx,index.ts}` | `AgentProvider`, `useAgent(): { ensureLogin(): Promise<string>; session: string \| null; history: [string, string][] }` | E1 |
- [ ] Run the tests until they pass. Commit `feat: add extension contracts and messaging protocol`, then `git tag foundation`.

### Wave 1

#### Stream A — UI kit

**A1 Styles, fonts, theme.** Files: `src/shared/assets/{styles,fonts,icons}/**`, `src/shared/hooks/useTheme.ts` (+ test), both HTML entrypoints' pre-paint script.
- [ ] Copy exactly the list in §2.2 and import `main.scss` once in each `main.tsx`.
- [ ] `useTheme` tests:
  - with no stored value and the system preferring dark, `theme === 'dark'`;
  - `setTheme('light')` writes `chrome.storage.local.theme='light'` and sets `document.documentElement.dataset.theme`. Mock `chrome.storage`.
- [ ] Verify the build and that both themes render body text in General Sans.
- [ ] Commit `feat(ui): add Coffer design tokens, fonts and theme`.

**A2 Primitives.** Files: `src/shared/ui/{Button,IconActionButton,Input,InputField,Tabs,FilterTabs,Panel,ListRow,SummaryList,Badge,TokenIcon,CopyableAddress,Skeleton,Spinner,Switch,EmptyState}/**`, `src/shared/hooks/useClipboard.ts`, `src/shared/utils/format.ts`, `src/pages/Kit/**` (dev-only route `#/kit` that renders every component in both themes), `docs/ui-kit.md`.
- [ ] Tests:
  - `Button` with `loading` is disabled, has `aria-busy="true"` and shows `Spinner`;
  - `Input` with `inputMode="decimal"` delivers `"1.5"` to `onChange` when the user types `"1,5"`;
  - `Tabs` calls `onChange('avalanche')` and sets `--tabs-active-index: 1`;
  - `CopyableAddress` renders `6Mu7…y1Q8` for `6Mu7abcdefghijkly1Q8` and copies the full value;
  - `TokenIcon` shows the first letter when the image fails;
  - `SummaryList` renders one row per item in order;
  - `ListRow` renders its trailing action as a separate button that does not trigger the row click.
- [ ] Implement each component fresh, per §2.1/§2.3, taking metrics from the reference column. Every class uses tokens or mixins; no hex in modules.
- [ ] Verify the Kit page in both themes at 360 px and 420 px wide.
- [ ] Commit `feat(ui): add wallet kit primitives`.

**A3 Overlays.** Files: `src/shared/ui/{Modal,Dropdown,Toast}/**`, `src/providers/ModalProvider/**`.
- [ ] Tests:
  - `openModal(TestModal, {title:'x'})` renders the title as a bottom sheet;
  - Escape and an overlay click close it after 220 ms (fake timers);
  - opening a second modal replaces the first;
  - `Dropdown` closes on outside click and on Escape.
- [ ] Commit `feat(ui): add bottom-sheet modal layer, menus and toasts`.

#### Stream B — Keys, vault, session

**B1 Keyring.** Files: `src/shared/lib/keyring/{mnemonic,derive}.ts` + tests.
- [ ] Tests:
  - `generateMnemonic()` returns 12 words that pass `validateMnemonic`;
  - `validateMnemonic('abandon … about')` (11× abandon + about) is true, and false when one word changes;
  - for that phrase, `deriveKeys(m).avalanche.address === '0x9858EfFD232B4033E47d90003D41EC34EcaEda94'` and `deriveKeys(m).solana.address === 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk'`. Before committing, cross-check the Solana vector by importing the phrase into a fresh Phantom profile and reading account 1;
  - `secretKey.length === 64` and `privateKey.length === 32`.
- [ ] Implement:
  - `generateMnemonic(): string` and `validateMnemonic(m: string): boolean` with @scure/bip39 English;
  - `deriveKeys(mnemonic: string): DerivedKeys` — the Solana key comes from micro-key-producer `slip10` at `m/44'/501'/0'/0'` with an @noble/curves ed25519 public key and base58 address; the EVM key comes from `@scure/bip32` at `m/44'/60'/0'/0/0` with `privateKeyToAddress` from viem/accounts.

- [ ] Commit `feat(keys): derive Solana and Avalanche keys from one mnemonic`.

**B2 Vault.** Files: `src/shared/lib/vault/{crypto,store}.ts` + tests.
- [ ] Tests:
  - `lockVault(m, 'pw')` then `unlockVault(v, 'pw')` returns `m`;
  - a wrong password rejects with `WrongPasswordError`;
  - a tampered ciphertext byte rejects;
  - two locks of the same input produce different `salt` and `iv`;
  - `v.iterations === 600000` and `v.kdf === 'pbkdf2-sha256'`.
- [ ] Implement:
  - `type LockedVault = { version: 1; kdf: 'pbkdf2-sha256'; iterations: number; salt: string; iv: string; ciphertext: string }` (base64 fields);
  - `lockVault(mnemonic, password): Promise<LockedVault>`;
  - `unlockVault(vault, password): Promise<{ mnemonic: string; keyBytes: Uint8Array }>`;
  - `decryptWithKey(vault, keyBytes): Promise<string>`;
  - `store.ts` with `readVault()`, `writeVault(v)` and `clearVault()` on `chrome.storage.local` key `vault`.
- [ ] Commit `feat(keys): add password vault on WebCrypto`.

**B3 Session.** Files: `src/entrypoints/background/lib/sessionStash.ts`, `src/shared/lib/session/{client,withKeys}.ts` + tests.
- [ ] Tests:
  - the stash returns the key before 60 s and `null` at 60 001 ms, using an injected clock;
  - `touch` extends the window;
  - `clear` empties it;
  - `withKeys` throws `LockedError` when the stash replies `{key:null}`;
  - `withKeys` passes keys to `run` and zero-fills `secretKey`/`privateKey` after `run` resolves *and* after it rejects (assert the arrays become all zero).
- [ ] Implement:
  - `createSessionStash(now: () => number, idleMs = 60_000)` with `handle(msg: SessionMessage): SessionReply` (the background wires it in F4);
  - `session.client` sends `chrome.runtime.sendMessage({channel: Channel.session, data})`;
  - `withKeys` per §1.5.
- [ ] Commit `feat(keys): add 60s idle session and scoped key access`.

#### Stream C — Solana adapter

**C1 RPC and balances.** Files: `src/shared/chains/solana/{rpc,balances,constants,types}.ts` + tests.
- [ ] Tests (mocked `Connection`):
  - SOL lamports and SPL plus Token-2022 accounts aggregate per mint into `TokenBalance` with `raw: bigint`;
  - two token accounts of one mint sum;
  - an RPC throw returns `{status:'unavailable'}` and never balances of 0;
  - a genesis hash mismatch returns `unavailable` with reason `wrongNetwork`.
- [ ] Implement:
  - `createConnection(): Connection` using `ChainDictionary.solana.rpcUrl`, commitment `confirmed`;
  - `assertMainnet(connection)`, cached per session;
  - `getSolanaBalances(owner: string): Promise<BalancesResult>`.
- [ ] Commit `feat(solana): read mainnet balances`.

**C2 Review by simulation.** Files: `src/shared/chains/solana/{simulation,review}.ts` + tests.
- [ ] Tests (fixture accounts):
  - a SOL transfer of 0.1 shows `balance SOL -100000000` minus the fee as `fee`;
  - an SPL `approve` via CPI shows an `approval` effect;
  - a simulation error gives `status:'wouldFail'`;
  - an unknown program id adds the `unknownProgram` warning;
  - an address lookup table that cannot be resolved gives `undetermined` with a reason.
- [ ] Implement `reviewSolanaTransaction(base64: string, owner: string): Promise<Review>`:
  - pre-state via `getMultipleAccounts` of the owner, the owner's ATAs touched and writable accounts;
  - post-state via `simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses } })`;
  - diff of lamports, token amounts, delegate and delegatedAmount;
  - fee via `getFeeForMessage`.

  The known-program allowlist is: System, SPL Token, Token-2022, ATA, Compute Budget, Memo, and the Coffer pool `8iQtGj9mcUfFUGaiCpPy89swC3s8YTC8FhVZWfgeZhwu` and single-token `7BpdUH1tzTSXLuQNo6YpjJ8Eagw8AkrS6cnkxiJdCFS2`. Message reviews (`solana.message`, `solana.signIn`) return `status:'ok'` with no effects and with the counterparty set to the origin.
- [ ] Commit `feat(solana): review transactions by simulated balance diff`.

**C3 Sign, submit, confirm, adapter.** Files: `src/shared/chains/solana/{sign,submit,confirm,adapter}.ts` + tests.
- [ ] Tests:
  - `execute` with `submit:false` returns `solana.signed` whose signature verifies against the owner pubkey;
  - `submit:true` calls `sendRawTransaction` once and returns the signature;
  - a review older than `REVIEW_TTL_MS` or past `lastValidBlockHeight` throws `StaleReviewError`;
  - a send timeout still returns the original signature;
  - `confirm` maps `getSignatureStatuses` (finalized/confirmed → `confirmed`, err → `failed`, none after 60 s → `unknown`);
  - a signer that is not the fee payer is rejected.
- [ ] Implement `solanaAdapter: ChainAdapter`. `execute` checks the fee payer equals the owner, signs a `VersionedTransaction` with the ed25519 secret, sends with `skipPreflight: false, maxRetries: 3`, and never re-signs on timeout. For messages it signs the bytes (`signMessage`, Sign-In-With-Solana text from the input).
- [ ] Commit `feat(solana): sign, submit and confirm`.

**C4 Transfer plan from the agent.** Files: `src/shared/chains/solana/transferPlan.ts` + test.
- [ ] Tests:
  - a plan whose message holds exactly one System transfer from the owner to `recipient` for `amount` yields a `SignRequest` with `submit:true`;
  - a plan with an extra instruction, another fee payer, an amount that differs from `plan.amount`, or SPL `TransferChecked` to an account other than `destination` throws `PlanMismatchError`.
- [ ] Implement `verifyTransferPlan(plan: TransferPlan, owner: string): SignRequest`. Decode `plan.message` (base64 message), wrap it into an unsigned `VersionedTransaction`, and serialize it to base64.
- [ ] Commit `feat(solana): verify agent transfer plans`.

#### Stream D — Avalanche adapter (viem)

**D1 Client and balances.** Files: `src/shared/chains/avalanche/{client,balances,constants,types}.ts` + tests.
- [ ] Tests (viem test transport):
  - AVAX `getBalance` plus USDC/WAVAX `balanceOf` give three `TokenBalance`s;
  - an `eth_chainId` other than `0xa86a` gives `unavailable/wrongNetwork`;
  - a transport error gives `unavailable`.
- [ ] Implement `publicClient` with `createPublicClient({ chain: avalanche, transport: http(rpcUrl) })` and `getAvalancheBalances(owner)`.
- [ ] Commit `feat(avalanche): read C-Chain balances`.

**D2 Review.** Files: `src/shared/chains/avalanche/{decode,review}.ts` + tests.
- [ ] Tests:
  - `approve(Aave Pool, 20 USDC)` gives an `approval` effect of exactly 20 000 000;
  - `approve(maxUint256)` gives `unlimited` plus the `unlimitedApproval` warning;
  - `Pool.supply(USDC, 20e6, owner, 0)` gives `balance USDC -20000000`;
  - `supply` with `onBehalfOf ≠ owner` adds the `unknownContract` warning and `status:'undetermined'`;
  - a failing `eth_call` gives `wouldFail`;
  - insufficient AVAX for `gas*maxFeePerGas` adds `insufficientGas`;
  - typed data with `domain.chainId ≠ 43114` throws `ChainNotAllowedError`;
  - a typed data `Permit` adds `permitSignature`.
- [ ] Implement `decodeCall(to, data)` with `decodeFunctionData` over pinned ABIs: ERC-20 `approve`/`transfer`, Aave V3 Pool `supply`/`withdraw`. Implement `reviewEvmRequest(request, owner): Promise<Review>` with `call`, `estimateGas` and `estimateFeesPerGas`.
- [ ] Commit `feat(avalanche): review calls with pinned ABIs`.

**D3 Sign, send, confirm, adapter.** Files: `src/shared/chains/avalanche/{sign,submit,confirm,adapter}.ts` + tests.
- [ ] Tests:
  - the signed tx is EIP-1559 type 2 with `chainId 43114`, the nonce from `getTransactionCount(pending)`, and gas from the review;
  - a nonce that changed since review throws `StaleReviewError`;
  - `personal_sign` and `signTypedData` recover to the owner;
  - a send timeout returns the original hash;
  - the receipt with `status:'success'` gives `confirmed` and `reverted` gives `failed`.
- [ ] Implement `avalancheAdapter: ChainAdapter` with `privateKeyToAccount(bytesToHex(keys.avalanche.privateKey))`, `signTransaction` + `sendRawTransaction`, and `waitForTransactionReceipt` (timeout 60 s → `unknown`).
- [ ] Commit `feat(avalanche): sign, send and confirm`.

#### Stream E — Agent API

**E1 Instance and auth.** Files: `src/shared/api/{instances/agent.ts,routes.ts,queryKeys.ts,queries/auth/{index,types,hooks}.ts}`, `src/providers/AgentProvider/**` + tests.
- [ ] Tests:
  - `buildLoginMessage({address, device, nonce})` equals the exact text in Global Constraints, joined with `\n` and no trailing newline;
  - `login` posts `/v1/challenge` then `/v1/login` with a base64 64-byte signature produced by an injected `sign(bytes)`;
  - the axios interceptor on 401 runs `relogin` once and retries, and a second 401 surfaces `AuthRequiredError`;
  - the token is never written to any storage (spy on `chrome.storage`).
- [ ] Implement:
  - an axios instance with `baseURL` `VITE_AGENT_API_URL`;
  - `ApiRoutes` constants;
  - `getChallenge`, `createLogin` (naming as in the frontend: get*/create*/update*/delete*);
  - `AgentProvider`, which keeps `{token, session, history}` in React state and exposes `ensureLogin()`. It signs through `withKeys(k => ed25519.sign(msg, k.solana.secretKey.slice(0, 32)))`.
- [ ] Commit `feat(api): authenticate with signed challenge`.

**E2 Chat, wallet, reset.** Files: `src/shared/api/queries/{chat,wallet}/{index,types,hooks}.ts` + tests.
- [ ] Tests:
  - `createChatMessage` sends `{session, message, chain}` for Solana and adds `evm_address` for Avalanche;
  - 409 → `ChatConflictError`, which the hook handles by calling `createReset` and refetching the session;
  - 429 → `QuotaError` carrying the backend message;
  - a message over 1 024 UTF-16 units is rejected client-side.
- [ ] Implement `useChatMutation`, `useResetChatMutation` and `useWalletQuery`. The wallet query stays available for the backend's view, but Home balances come from the adapters.
- [ ] Commit `feat(api): chat, reset and wallet queries`.

#### Stream F — dApp bridge

**F1 Injected Solana wallet.** Files: `src/entrypoints/injected/{index.ts,lib/{bridge,solanaWallet}.ts}` + tests.
- [ ] Tests (jsdom):
  - registration dispatches `wallet-standard:register-wallet` with name `CWallet`, `chains ['solana:mainnet']` and features `standard:connect`, `standard:disconnect`, `standard:events`, `solana:signIn`, `solana:signMessage`, `solana:signTransaction`, `solana:signAndSendTransaction`;
  - `connect` resolves accounts from a mocked bridge reply;
  - a bridge error with code 4001 rejects with the same code;
  - `window.solana` is not overwritten when already defined.
- [ ] Implement `bridge.request(chain, method, params): Promise<unknown>`, which dispatches `CustomEvent(Channel.page)`, awaits `Channel.content` by id, and times out after 5 min. `solanaWallet` implements the Wallet Standard `Wallet` (icon is the data URI of the brand logo).
- [ ] Commit `feat(dapp): register Solana wallet via Wallet Standard`.

**F2 Injected EVM provider.** Files: `src/entrypoints/injected/lib/{eip1193Provider,eip6963}.ts` + tests.
- [ ] Tests:
  - `eth_chainId` resolves `0xa86a` locally;
  - `wallet_switchEthereumChain [{chainId:'0x1'}]` rejects 4902 and `0xa86a` resolves `null`;
  - `eth_sign` rejects 4200;
  - `eip6963:requestProvider` triggers `eip6963:announceProvider` with `info {uuid, name:'CWallet', icon, rdns:'so.coffer.cwallet'}`;
  - `accountsChanged` fires after a bridge event;
  - `window.ethereum` is set only when absent.
- [ ] Implement `createEip1193Provider(bridge)` (EventEmitter-compatible `on/removeListener`) and `announceEip6963(provider)`.
- [ ] Commit `feat(dapp): EIP-1193 provider with EIP-6963 discovery`.

**F3 Content relay.** Files: `src/entrypoints/content/index.ts` + test.
- [ ] Tests:
  - a page event with a valid `DappRequest` is forwarded as `{channel: Channel.dapp, data}`;
  - an invalid payload is dropped;
  - the reply is dispatched as `Channel.content`.
- [ ] Implement `injectScript()` at `document_start` and `relay()`.
- [ ] Commit `feat(dapp): content relay`.

**F4 Background router, grants, approval windows.** Files: `src/entrypoints/background/{index.ts,lib/{router,grants,approvalWindows,cooldown}.ts}` + tests.
- [ ] Tests (mocked `browser`):
  - origin `"null"` or a non-http(s) origin is ignored;
  - `connect` from an unknown origin opens one popup `popup.html#/approve/<id>`;
  - a second request from the same origin while one is open is rejected;
  - closing the window answers 4001 and starts the 30 s cooldown;
  - a sign request from an origin without a grant answers 4100;
  - a grant bound to another address than the active one answers 4100;
  - an `answer` from a sender whose `url` is not an extension page is ignored;
  - a worker restart (new router instance) answers an unknown id with `RpcError.expired`;
  - an `activeChain` or `activeAddress` change in storage revokes grants and rejects open requests;
  - `eth_chainId`, `eth_accounts` (granted) and `wallet_switchEthereumChain` are answered without a window.
- [ ] Implement `createRouter(deps)`, `grants` (storage.local `grants: Grant[]`), `approvalWindows` (one per origin, 380 × 640 at the right edge), and `cooldown`. In `index.ts`, wire the router, `createSessionStash` from B3 (the session channel), the lock alarm (`periodInMinutes: 0.5`, clears the stash when idle), `storage.local.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'})`, and `sidePanel.setPanelBehavior({openPanelOnActionClick:true})`.
- [ ] Commit `feat(dapp): background router, grants and approval windows`.

### Wave 2

#### Stream G — Pages and providers (starts after A2; uses fakes until B–E merge)

**G1 Providers and router.** Files: `src/providers/{QueryProvider,SessionProvider,NetworkProvider}/**`, `src/entrypoints/sidepanel/{App,router}.tsx` + tests.
- [ ] Tests:
  - `SessionProvider` reports `status: 'noWallet' | 'locked' | 'unlocked'` from the vault and stash;
  - `unlock(wrong)` surfaces `WrongPasswordError`;
  - `lock()` clears the stash;
  - a route guard sends `noWallet` → `/onboarding` and `locked` → `/unlock`;
  - `NetworkProvider.setActiveChain('avalanche')` writes `chrome.storage.local.activeChain` and calls the `onChainChange` subscribers.
- [ ] Implement with `createHashRouter`. Activity in the app calls `session.touch()`, throttled to 5 s.
- [ ] Commit `feat(app): session, network providers and side panel router`.

**G2 Onboarding and Unlock.** Files: `src/pages/{Onboarding,Unlock}/**` + tests.
- [ ] Tests:
  - Create shows 12 words, then BackupCheck asks for words #3, #7 and #11 and blocks Continue until they match;
  - Import rejects an invalid phrase with the message "Recovery phrase is not valid";
  - the SetPassword zod schema requires ≥ 8 characters and equal confirmation;
  - completion writes the vault and lands on `/`;
  - Unlock with the wrong password shows "Wrong password" and keeps the field.
- [ ] Implement with react-hook-form + zod (`lib/setPasswordSchema.ts`, `lib/importSchema.ts`). The phrase is never put in the URL or storage before encryption. Copy text comes from an `OnboardingCopyDictionary`.
- [ ] Commit `feat(app): onboarding and unlock`.

**G3 Home and Settings.** Files: `src/pages/Home/{Home.tsx,Home.module.scss,components/{HomeHeader,Balances}/**}`, `src/pages/Settings/**` + tests.
- [ ] Tests:
  - the header shows the active chain's address (`CopyableAddress`) and a "Mainnet" badge;
  - a `Tabs` switch Solana↔Avalanche changes the address and balances query key;
  - the chain switch notifies `onChainChange` subscribers;
  - `unavailable` balances render "Unavailable" with a retry, not zeros;
  - Settings lists grants with origin and chain, and Revoke removes one;
  - Reset wallet asks for confirmation, then clears the vault, grants and chat.
- [ ] Implement the Home layout: header (logo, network `Tabs`, address, lock and settings `IconActionButton`s), `Balances` (`TokenIcon` + amounts from `utils/format`), and the `Chat` slot rendered by Stream H.
- [ ] Commit `feat(app): home, balances and settings`.

#### Stream H — Review, chat, approvals (starts after A2; uses fakes until B–F merge)

**H1 ActionReview feature.** Files: `src/features/ActionReview/{ReviewSheet/**,hooks/{useReview,useExecute}.ts,lib/reviewRows.ts}` + tests.
- [ ] Tests:
  - rows render from `Review` only: title from `ReviewTitleDictionary[request.kind]`, then effects (`-20 USDC`), approvals (spender + amount, with "Unlimited" in warning tone), fee, network, and counterparty (origin or "CWallet agent");
  - `status:'wouldFail'` disables Sign and shows the reason;
  - `undetermined` shows the reason and requires an extra "I understand" switch before Sign;
  - every `WarningCode` maps to copy via `WarningDictionary`;
  - Sign calls `withKeys` → `adapter.execute` exactly once and shows a pending, then confirmed or failed state with an explorer link;
  - a `LockedError` from `withKeys` shows Unlock inline and does not call `execute`;
  - a review older than 60 s re-runs `review` before enabling Sign.
- [ ] Implement `ReviewSheet` (`Panel` + `SummaryList` + `Button` Sign `primary`, Reject `secondary`), `useReview(request)` (react-query keyed by request hash) and `useExecute()`.
- [ ] Commit `feat(review): unified review sheet`.

**H2 Chat.** Files: `src/pages/Home/components/Chat/{Chat.tsx,components/**,lib/parseCommand.ts,hooks/useAgentChat.ts}` + tests.
- [ ] `parseCommand(message, family)` tests (case-insensitive, amounts must parse as positive decimals):
  - `coffer swap 0.1 SOL to USDC` → `{family:'coffer', op:'swap', amount:'0.1', tokenIn:'SOL', tokenOut:'USDC', slippageBps:50}`;
  - `aave supply 20 USDC` → `aaveSupply`;
  - `aave withdraw 5 USDC` → `aaveWithdraw`;
  - `send 1 AVAX to 0x…40hex` → `transfer`;
  - `jupiter swap …`, `kamino supply …`, `aave supply max USDC` and `aave supply 20 USDT` → `null`.
- [ ] Chat tests:
  - shows only the newest 3 messages, a persistent composer and New chat;
  - New chat calls reset and clears the local proposals;
  - a reply with `plan` opens `ReviewSheet` with the verified request;
  - a reply with `action` and a parsable command opens review for each `SignRequest` in order (approve, then supply);
  - an unparsable or unsupported family appends the notice "This action is not supported in this version." and builds nothing;
  - Avalanche messages include `evm_address`;
  - an `onChainChange` notification discards the pending proposals and closes an open review.
- [ ] Implement `useAgentChat` on top of the E2 hooks and the `AgentProvider.ensureLogin()`.
- [ ] Commit `feat(chat): agent chat with reviewed proposals`.

**H3 Approval popup.** Files: `src/pages/Approval/**`, `src/entrypoints/popup/{App,router}.tsx` + tests.
- [ ] Tests:
  - `ConnectApproval` shows the origin, chain and address, Approve answers `{result:{accounts:[address]}}`, Reject answers 4001;
  - `SignApproval` maps a `PendingDappRequest` to a `SignRequest` (`signTransaction` → `submit:false`, `signAndSendTransaction` → `submit:true`, `signAllTransactions` → one sheet per transaction, sequential, any reject rejects the whole request, `eth_sendTransaction` → `evm.transaction`, `personal_sign` → `evm.personalSign`, `eth_signTypedData_v4` → `evm.typedData`);
  - the reply for an unknown id shows "Request expired" with no Sign button;
  - a locked session shows the inline Unlock first.
- [ ] Implement with the same providers as the side panel (no router guard to onboarding: no wallet → answer 4100).
- [ ] Commit `feat(dapp): approval popup`.

#### Stream C5 / D4 — Action builders (one session, after C3 and D3 merge)

**C5 Coffer swap.** Files: `src/shared/chains/solana/cofferSwap.ts` + test.
- [ ] Tests:
  - an intent `swap 0.1 SOL → USDC` resolves mints from `constants/tokens.ts`, picks the deepest pool containing both mints from the Coffer backend, builds with `quoteSwap` → `resolveSwapExtraAccounts` → `buildSwapTx`, and sets `minAmountOut = amountOutReceived × (10000 − slippageBps) / 10000` (integer, > 0);
  - an unknown symbol throws `UnknownTokenError`;
  - no pool with both mints throws `NoRouteError`;
  - the SDK config uses `getConfig('mainnet', { programs: MAINNET_V51_FACTORY_PROGRAMS, rpcEndpoints: [rpcUrl] })`.

  Units: MCP uses bps, the SDK uses hundredths of bps for swap slippage. Convert once in this file.
- [ ] Implement `buildCofferSwap(intent, owner): Promise<SignRequest[]>` and wire it into `solanaAdapter.buildAction`.
- [ ] Commit `feat(solana): build Coffer single-pool swaps`.

**D4 Aave and transfers.** Files: `src/shared/chains/avalanche/{aave,transfer}.ts` + tests.
- [ ] Tests:
  - `aaveSupply 20 USDC` → `[approve(Pool, 20e6) only if allowance < 20e6, Pool.supply(USDC, 20e6, owner, 0)]`;
  - `aaveWithdraw 5 USDC` → `[Pool.withdraw(USDC, 5e6, owner)]`;
  - `transfer 1 AVAX` → value transfer;
  - `transfer 2 USDC` → ERC-20 `transfer`;
  - amounts above the balance throw `InsufficientBalanceError`.
- [ ] Implement `buildAaveAction(intent, owner)` and `buildEvmTransfer(intent, owner)` and wire them into `avalancheAdapter.buildAction`.
- [ ] Commit `feat(avalanche): build Aave supply/withdraw and transfers`.

### Wave 3 — Integration (lead)

**I1 Wiring.** Replace the fakes in providers and entrypoints with the real modules (`getChainAdapter`, `withKeys`, the agent API, the session client). Check that `npm run build` passes and that the bundle analysis shows no viem, web3.js or React in `background.js` or `injected.js`. Commit `feat: wire extension modules`.

**I2 Smoke test.** Files: `e2e/extension.spec.ts` (Playwright `chromium.launchPersistentContext` with `--load-extension`).
- [ ] Create a wallet from the public vector with an ephemeral profile.
- [ ] Unlock, then see both addresses.
- [ ] A local test dApp page (`e2e/fixtures/dapp.html`) connects via Wallet Standard and EIP-6963, the approval popup appears, and Approve returns the address.
- [ ] A chat message against the local Rust service returns an answer.
- [ ] Sign a simulated transfer with the RPC intercepted. **No mainnet broadcast.**
- [ ] Commit `test: extension smoke flow`.

**I3 Review.** Run one whole-branch review by a fresh reviewer against this plan and Global Constraints. Fix the findings, then hand over to the owner for manual testing before any push.

---

## Self-review notes

- **Spec coverage.**
  - §1 custody/lock → B2/B3/H1; §3 auth/storage → B, E1, F4; §6 approval policy → C2/C3/D2/D3/H1; §7 Coffer → C5; §9 Avalanche/Aave → D; §13 dApp → F, H3; backend API → E.
  - Jupiter, Kamino and Uniswap are deliberately out of MVP: the parser returns `null` and the chat shows the unsupported notice.
- **Deferred** (not in MVP): multiple wallets in UI (the vault format allows it), Kamino, Jupiter, Uniswap, iOS, WalletConnect, Firefox build.
