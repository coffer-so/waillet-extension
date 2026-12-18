# Waillet extension

Chrome MV3 wallet for Solana mainnet and Avalanche C-Chain with an agent chat backed by the Waillet backend.

## Setup

```sh
npm install
cp .env.example .env
```

## Scripts

| Command             | What it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run dev`       | WXT dev mode with reload                          |
| `npm run build`     | production build into `.output/chrome-mv3`        |
| `npm run zip`       | packaged build                                    |
| `npm run typecheck` | `wxt prepare` and `tsc --noEmit`                  |
| `npm run lint`      | ESLint with the layer boundary rules              |
| `npm test`          | Vitest, `node` and `dom` projects                 |
| `npm run e2e`       | Playwright smoke test against the built extension |

## Load the build

1. `npm run build`
2. Open `chrome://extensions`, enable Developer mode, click **Load unpacked** and pick `.output/chrome-mv3`.
3. Click the Waillet toolbar icon to open the side panel.

## Backend

The agent API base URL comes from `VITE_AGENT_API_URL` (default `http://127.0.0.1:8787`). See the backend README for running it locally.

## Plan

`docs/plans/2026-12-18-waillet-extension-mvp.md`
