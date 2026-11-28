import { spawn } from 'node:child_process'

type Opener = (url: string) => void

function systemOpener(url: string) {
  const [cmd, args] =
    process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]
  try {
    const child = spawn(cmd as string, args as string[], { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => undefined)
    child.unref()
  } catch {
    /* no browser to open: the app still shows the link */
  }
}

let opener: Opener = systemOpener

export function setLinkOpenerForTests(o: Opener | null) {
  opener = o ?? systemOpener
}

export function openLinkHere(appBaseUrl: string, linkUrl: string, userCode: string) {
  let target: URL
  try {
    target = new URL(linkUrl)
  } catch {
    return
  }
  if (target.origin !== new URL(appBaseUrl).origin || !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(userCode)) return
  target.searchParams.set('code', userCode)
  opener(target.toString())
}
