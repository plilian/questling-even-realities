import { describe, expect, it } from 'vitest'
import { OsEventTypeList, type EvenAppBridge, type EvenHubEvent } from '@evenrealities/even_hub_sdk'
import { EvenDevice } from '../../src/device/even'
import type { GlassesInput, Lifecycle } from '../../src/device/types'

function fakeBridge() {
  let handler: (e: EvenHubEvent) => void = () => undefined
  const bridge = { onEvenHubEvent: (cb: (e: EvenHubEvent) => void) => ((handler = cb), () => undefined) } as unknown as EvenAppBridge
  return { bridge, send: (e: EvenHubEvent) => handler(e) }
}
const sys = (eventType: number): EvenHubEvent => ({ sysEvent: { eventType } }) as unknown as EvenHubEvent
const menuPick = (itemID: number): EvenHubEvent => ({ menuItemClickEvent: { itemID } }) as unknown as EvenHubEvent

function setup() {
  const { bridge, send } = fakeBridge()
  const device = new EvenDevice(bridge)
  const life: Lifecycle[] = []
  const inputs: GlassesInput[] = []
  device.onLifecycle((l) => life.push(l))
  device.onInput((i) => inputs.push(i))
  return { send, life, inputs }
}

describe('glasses Menu and the app lifecycle', () => {
  it('opening and closing the Menu is not the app coming back or going away', () => {
    const { send, life, inputs } = setup()
    send(sys(OsEventTypeList.FOREGROUND_ENTER_EVENT))
    send(menuPick(6))
    send(sys(OsEventTypeList.FOREGROUND_EXIT_EVENT))
    expect(inputs).toEqual([{ kind: 'menu', itemId: 6 }])
    expect(life).toEqual([])
    send(sys(OsEventTypeList.FOREGROUND_ENTER_EVENT))
    send(sys(OsEventTypeList.FOREGROUND_EXIT_EVENT))
    expect(life).toEqual([])
  })

  it('a real trip to the background and back is still reported', () => {
    const { send, life } = setup()
    send(sys(OsEventTypeList.FOREGROUND_EXIT_EVENT))
    send(sys(OsEventTypeList.FOREGROUND_ENTER_EVENT))
    expect(life).toEqual(['background', 'foreground'])
    send(sys(OsEventTypeList.FOREGROUND_ENTER_EVENT))
    send(menuPick(2))
    send(sys(OsEventTypeList.FOREGROUND_EXIT_EVENT))
    expect(life).toEqual(['background', 'foreground'])
  })

  it('a pick is delivered even when the host reports the close first', () => {
    const { send, life, inputs } = setup()
    send(sys(OsEventTypeList.FOREGROUND_ENTER_EVENT))
    send(sys(OsEventTypeList.FOREGROUND_EXIT_EVENT))
    send(menuPick(4))
    expect(inputs).toEqual([{ kind: 'menu', itemId: 4 }])
    expect(life).toEqual([])
  })

  it('leaving the app for good is reported', () => {
    const { send, life } = setup()
    send(sys(OsEventTypeList.SYSTEM_EXIT_EVENT))
    expect(life).toEqual(['exit'])
  })
})
