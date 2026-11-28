import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { EvenDevice } from './even'
import { PreviewDevice } from './preview'
import type { Device } from './types'

export async function detectDevice(): Promise<Device> {
  const force = new URLSearchParams(location.search).get('device')
  if (force === 'preview') return new PreviewDevice()
  const hasHost = () => typeof (window as unknown as { flutter_inappwebview?: { callHandler?: unknown } }).flutter_inappwebview?.callHandler === 'function'
  for (let i = 0; i < 10 && !hasHost(); i++) await new Promise((r) => setTimeout(r, 100))
  if (!hasHost()) return new PreviewDevice()
  try {
    const bridge = await Promise.race([
      waitForEvenAppBridge(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('bridge_timeout')), 6000)),
    ])
    return new EvenDevice(bridge)
  } catch {
    return new PreviewDevice()
  }
}
