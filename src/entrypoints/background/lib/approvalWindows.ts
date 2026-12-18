import { browser } from 'wxt/browser'

const WIDTH = 380
const HEIGHT = 640

const rightEdge = async () => {
  try {
    const anchor = await browser.windows.getLastFocused()
    if (anchor?.left === undefined || anchor.width === undefined) return {}
    return {
      left: Math.max(anchor.left + anchor.width - WIDTH, 0),
      top: anchor.top,
    }
  } catch {
    return {}
  }
}

const open = async (requestId: string) => {
  const created = await browser.windows.create({
    url: browser.runtime.getURL(
      `/popup.html#/approve/${encodeURIComponent(requestId)}`
    ),
    type: 'popup',
    width: WIDTH,
    height: HEIGHT,
    ...(await rightEdge()),
  })
  return created?.id ?? null
}

const close = (windowId: number) =>
  browser.windows.remove(windowId).catch(() => undefined)

export const approvalWindows = { open, close }
