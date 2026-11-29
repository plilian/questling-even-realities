import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { GeminiProvider, rankFallbacks } from '../../server/gemini'
import type { AiRequest } from '../../src/shared/ai'
import { FakeGemini } from '../fakes/gemini'

const fake = new FakeGemini()
const req: AiRequest = {
  mode: 'chat',
  companionId: 'optimist',
  language: { adultEnabled: false, profanityLevel: 'none', roastIntensity: 'medium', intensity: 'balanced', revision: 0 },
  context: { nowLocal: '2026-11-28T21:00', weekday: 'Sat', tz: 'Europe/Istanbul', level: 1, quests: [], completedToday: [], calendar: null, memory: [], recentTurns: [], messages: [], replyingTo: null, documents: [] },
  message: 'Say hi.',
}
const provider = (model: string) => new GeminiProvider('test-key-test-key', model, { baseUrl: fake.base, hedgeMs: 80 })

beforeAll(() => fake.start())
afterAll(() => fake.stop())
beforeEach(() => fake.reset())

describe('Gemini: a busy or missing model does not stop the companion', () => {
  it('answers from the next model the key can use, then stays on it for a while', async () => {
    fake.models = { 'gemini-3.8-flash': 'busy', 'gemini-3.8-flash-lite': 'ok', 'gemini-3.5-flash': 'ok', 'gemini-3.8-pro': 'ok' }
    const p = provider('gemini-3.8-flash')
    const r = await p.generate(req, new AbortController().signal)
    expect(r.ok && r.response.dialogue).toBe('On it.')
    expect(fake.calls.map((c) => c.model).slice(0, 2)).toEqual(['gemini-3.8-flash', 'gemini-3.8-flash-lite'])
    expect(fake.listCalls).toBe(1)
    fake.calls = []
    expect((await p.generate(req, new AbortController().signal)).ok).toBe(true)
    expect(fake.calls.map((c) => c.model)).toEqual(['gemini-3.8-flash-lite'])
    expect(fake.listCalls).toBe(1)
  })

  it('a model name that no longer exists falls through to one that does', async () => {
    fake.models = { 'gemini-4.0-flash': 'ok' }
    const r = await provider('gemini-3.8-flash').generate(req, new AbortController().signal)
    expect(r.ok).toBe(true)
    expect(fake.calls.map((c) => c.model)).toEqual(['gemini-3.8-flash', 'gemini-4.0-flash'])
  })

  it('a model that rejects the thinking setting is asked again without it', async () => {
    fake.models = { 'gemini-2.5-flash': 'no_thinking' }
    const r = await provider('gemini-2.5-flash').generate(req, new AbortController().signal)
    expect(r.ok).toBe(true)
    expect(fake.calls).toEqual([
      { model: 'gemini-2.5-flash', thinking: true, schema: true },
      { model: 'gemini-2.5-flash', thinking: false, schema: true },
    ])
  })

  it('when every model is busy it says so quickly instead of hanging', async () => {
    fake.models = { 'gemini-3.8-flash': 'busy', 'gemini-3.8-flash-lite': 'busy', 'gemini-3.5-flash': 'busy' }
    const t = Date.now()
    const r = await provider('gemini-3.8-flash').generate(req, new AbortController().signal)
    expect(r).toEqual({ ok: false, error: 'upstream_error' })
    expect(Date.now() - t).toBeLessThan(4000)
  })

  it('stops at the caller’s deadline when nothing answers', async () => {
    fake.models = { 'gemini-3.8-flash': 'silent', 'gemini-3.8-flash-lite': 'silent' }
    const ctrl = new AbortController()
    setTimeout(() => ctrl.abort(), 700)
    const t = Date.now()
    const r = await provider('gemini-3.8-flash').generate(req, ctrl.signal)
    expect(r).toEqual({ ok: false, error: 'timeout' })
    expect(Date.now() - t).toBeLessThan(3000)
  })

  it('ranks stable flash models first, newest first, and never repeats the main model', () => {
    expect(rankFallbacks(['gemini-3.5-flash', 'gemini-3.8-flash-lite', 'gemini-3.8-flash', 'gemini-3.8-pro', 'gemini-3.8-flash-preview-tts', 'gemini-flash-latest'], 'gemini-3.8-flash')).toEqual(['gemini-3.8-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'])
    expect(rankFallbacks([], 'gemini-3.8-flash')).toEqual(['gemini-flash-lite-latest', 'gemini-flash-latest'])
    expect(rankFallbacks(['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'], 'gemini-3.8-flash')).toEqual(['gemini-3.8-flash-lite', 'gemini-3.7-flash', 'gemini-2.5-flash'])
  })

  it('a slow main model gets company: the first good answer wins', async () => {
    fake.models = { 'gemini-3.8-flash': 'slow', 'gemini-3.8-flash-lite': 'ok' }
    fake.slowMs = 1500
    const t = Date.now()
    const r = await provider('gemini-3.8-flash').generate(req, new AbortController().signal)
    expect(r.ok).toBe(true)
    expect(Date.now() - t).toBeLessThan(1200)
    expect(fake.calls.map((c) => c.model)).toEqual(['gemini-3.8-flash', 'gemini-3.8-flash-lite'])
  })

  it('a model that is busy for a moment is asked again', async () => {
    fake.models = { 'gemini-3.8-flash': 'busy_once' }
    const r = await provider('gemini-3.8-flash').generate(req, new AbortController().signal)
    expect(r.ok).toBe(true)
    expect(fake.calls.filter((c) => c.model === 'gemini-3.8-flash')).toHaveLength(2)
  })
})
