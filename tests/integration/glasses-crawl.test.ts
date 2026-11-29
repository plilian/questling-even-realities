import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/app/controller'
import { api } from '../../src/ai/api'
import { FakeDevice } from '../fakes/device'
import { validatePage } from '../../src/glasses/page'
import { GLASSES_MENU } from '../../src/glasses/screens'
import type { GlassesInput } from '../../src/device/types'

const wait = (ms = 6) => new Promise((r) => setTimeout(r, ms))

const realLog = console.log
beforeEach(() => {
  console.log = (...a: unknown[]) => (String(a[0]).startsWith('[questling/') ? undefined : realLog(...a))
  api.clearSession()
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
})
afterEach(() => {
  console.log = realLog
  vi.unstubAllGlobals()
})

async function fresh() {
  const device = new FakeDevice()
  const app = new App()
  await app.boot(device, { forceDemo: true, resetDemo: true, demoNotes: true })
  await app.refreshServer()
  await wait(20)
  return { app, device }
}

function sig(app: App, device: FakeDevice): string {
  const p = device.last
  const s = app.getSnapshot()
  return JSON.stringify([p.screen, p.texts.map((t) => t.content), p.lists.map((l) => l.items), s.toasts.length, s.proposal?.status ?? null, s.voice.state, s.notice?.id ?? null, s.brief?.kind ?? null, s.focus?.questId ?? null])
}
const key = (device: FakeDevice) => `${device.last.screen}|${device.last.lists.map((l) => l.items.length).join(',')}`

async function replay(path: GlassesInput[]) {
  const x = await fresh()
  for (const i of path) {
    x.device.input(i)
    await wait()
  }
  return x
}

describe('glasses: every screen, every button', () => {
  it('no dead rows, no invalid pages, no errors, on every reachable screen', async () => {
    const errors: string[] = []
    const onRejection = (e: unknown) => errors.push(`unhandled: ${String((e as Error)?.message ?? e)}`)
    process.on('unhandledRejection', onRejection)
    const seen = new Map<string, GlassesInput[]>()
    const queue: GlassesInput[][] = [[]]
    const dead: string[] = []
    const invalid: string[] = []
    let presses = 0
    while (queue.length && seen.size < 60) {
      const path = queue.shift()!
      const here = await replay(path)
      const k = key(here.device)
      if (seen.has(k)) {
        here.app.dispose()
        continue
      }
      seen.set(k, path)
      const rows = here.device.last.lists.find((l) => l.capture)?.items ?? []
      const screen = here.device.last.screen
      here.app.dispose()
      const inputs: Array<{ name: string; input: GlassesInput; mustAct: boolean }> = [
        ...rows.map((label, index) => ({ name: `row ${index} “${label}”`, input: { kind: 'select', index } as GlassesInput, mustAct: true })),
        { name: 'tap', input: { kind: 'tap' }, mustAct: false },
        { name: 'double tap', input: { kind: 'double' }, mustAct: screen !== 'setup' && screen !== 'home' },
        { name: 'up', input: { kind: 'up' }, mustAct: false },
        { name: 'down', input: { kind: 'down' }, mustAct: false },
        { name: 'long press', input: { kind: 'long_press' }, mustAct: false },
        ...GLASSES_MENU.map((m) => ({ name: `menu “${m.name}”`, input: { kind: 'menu', itemId: m.id } as GlassesInput, mustAct: false })),
      ]
      for (const step of inputs) {
        const x = await replay(path)
        const before = sig(x.app, x.device)
        const pagesBefore = x.device.pages.length
        try {
          x.device.input(step.input)
          await wait(12)
        } catch (e) {
          errors.push(`${screen} · ${step.name}: ${(e as Error).message}`)
        }
        presses++
        for (const p of x.device.pages.slice(pagesBefore)) {
          const bad = validatePage(p)
          if (bad.length) invalid.push(`${screen} · ${step.name} → ${p.screen}: ${bad.join('; ')}`)
        }
        const after = sig(x.app, x.device)
        if (step.mustAct && after === before) dead.push(`${screen} · ${step.name}`)
        if (path.length < 4 && !seen.has(key(x.device))) queue.push([...path, step.input])
        x.app.dispose()
      }
    }
    process.off('unhandledRejection', onRejection)
    const screens = [...new Set([...seen.keys()].map((k) => k.split('|')[0]))]
    console.log(`glasses crawl: ${seen.size} states on ${screens.length} screens, ${presses} presses\n${screens.join(', ')}`)
    expect(errors).toEqual([])
    expect(invalid).toEqual([])
    expect(dead).toEqual([])
    expect(screens.length).toBeGreaterThanOrEqual(15)
  }, 120_000)
})
