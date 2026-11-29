import { GoogleGenAI, HarmBlockThreshold, HarmCategory, ThinkingLevel } from '@google/genai'
import { GEMINI_RESPONSE_JSON_SCHEMA, normalizeModelActions, parseAiResponse, type AiProviderId, type AiRequest, type AiResponse } from '../src/shared/ai'
import { buildSystemInstruction, buildUserContent } from './prompt'

export type AiFailure = 'not_configured' | 'timeout' | 'rate_limited' | 'refused' | 'invalid_output' | 'upstream_error'

export type AiResult = { ok: true; response: AiResponse } | { ok: false; error: AiFailure }

export interface AiProvider {
  readonly id: AiProviderId
  readonly model: string
  readonly audio: boolean
  generate(req: AiRequest, signal: AbortSignal): Promise<AiResult>
}

export function safetyFor(req: AiRequest) {
  const full = req.companionId === 'savage' && req.language.adultEnabled && req.language.profanityLevel === 'uncensored'
  return [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: full ? HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE : HarmBlockThreshold.BLOCK_LOW_AND_ABOVE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
  ]
}

const DEFAULT_BASE = 'https://generativelanguage.googleapis.com'
const ALIASES = ['gemini-flash-lite-latest', 'gemini-flash-latest']
const TRY_MS = 15_000
const HEDGE_MS = 2500
const STICKY_MS = 3 * 60_000
const MAX_OTHERS = 3

type Try = { thinking: boolean; schema: boolean; maxOut: number }
type Outcome = { result: AiResult; next: 'done' | 'simpler' | 'other_model'; busy?: boolean }

function version(name: string): number {
  const m = /^gemini-(\d+(?:\.\d+)?)/.exec(name)
  return m ? Number(m[1]) : 0
}

export function rankFallbacks(names: string[], primary: string): string[] {
  const stable = names.filter((n) => /^gemini-\d+(?:\.\d+)?-flash(?:-lite)?$/.test(n))
  const byNewest = (a: string, b: string) => version(b) - version(a)
  const flash = stable.filter((n) => !n.endsWith('-lite') && n !== primary).sort(byNewest)
  const lite = stable.filter((n) => n.endsWith('-lite') && n !== primary).sort(byNewest)
  const pv = version(primary)
  const out = [
    lite[0],
    flash.find((n) => version(n) < pv) ?? flash[0],
    flash.find((n) => Math.floor(version(n)) < Math.floor(pv)),
    lite[1],
    ...ALIASES.filter((a) => names.length === 0 || names.includes(a)),
    ...flash,
  ]
  return [...new Set(out.filter((n): n is string => !!n && n !== primary))].slice(0, MAX_OTHERS)
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true })
  })

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const
  readonly audio = true
  private client: GoogleGenAI
  private readonly base: string
  private fallbacks: string[] | null
  private sticky: { model: string; until: number } | null = null
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    opts: { baseUrl?: string | null; fallbackModels?: string[]; hedgeMs?: number } = {},
  ) {
    this.base = (opts.baseUrl || DEFAULT_BASE).replace(/\/$/, '')
    this.client = new GoogleGenAI({ apiKey, ...(opts.baseUrl ? { httpOptions: { baseUrl: this.base } } : {}) })
    this.fallbacks = opts.fallbackModels?.length ? opts.fallbackModels.filter((m) => m !== model) : null
    this.hedgeMs = opts.hedgeMs ?? HEDGE_MS
  }
  private readonly hedgeMs: number

  private async otherModels(signal: AbortSignal): Promise<string[]> {
    if (this.fallbacks) return this.fallbacks
    let names: string[] = []
    try {
      const r = await fetch(`${this.base}/v1beta/models?pageSize=200`, { headers: { 'x-goog-api-key': this.apiKey }, signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]) })
      if (r.ok) {
        const body = (await r.json()) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> }
        names = (body.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => String(m.name ?? '').replace(/^models\//, ''))
      }
    } catch {
      /* the aliases still give us something to try */
    }
    const ranked = rankFallbacks(names, this.model)
    if (names.length) {
      this.fallbacks = ranked
      diag(`gemini: other models for this key: ${ranked.join(', ') || 'none'}`)
    }
    return ranked
  }

  async generate(req: AiRequest, signal: AbortSignal): Promise<AiResult> {
    if (this.sticky && this.sticky.until < Date.now()) this.sticky = null
    const first = this.sticky?.model ?? this.model
    return new Promise<AiResult>((resolve) => {
      const order: string[] = [first]
      const stops: AbortController[] = []
      const timers: Array<ReturnType<typeof setTimeout>> = []
      let started = 0
      let running = 0
      let listing: Promise<void> | null = null
      let done = false
      let refused = false
      let last: AiResult = { ok: false, error: 'upstream_error' }
      const finish = (r: AiResult) => {
        if (done) return
        done = true
        for (const t of timers) clearTimeout(t)
        for (const c of stops) c.abort()
        resolve(r)
      }
      const more = () =>
        (listing ??= (async () => {
          const others = [...(first === this.model ? [] : [this.model]), ...(await this.otherModels(signal))]
          for (const m of others) if (!order.includes(m)) order.push(m)
        })())
      const startNext = async () => {
        if (done) return
        if (started >= order.length) await more()
        if (done || started >= order.length) {
          if (!running) finish(refused ? { ok: false, error: 'refused' } : signal.aborted ? { ok: false, error: 'timeout' } : last)
          return
        }
        const model = order[started++]!
        const stop = new AbortController()
        stops.push(stop)
        running++
        timers.push(setTimeout(() => void startNext(), this.hedgeMs))
        const r = await this.onModel(model, req, AbortSignal.any([signal, stop.signal]))
        running--
        if (done) return
        if (r.ok) {
          this.sticky = model === this.model ? null : { model, until: Date.now() + STICKY_MS }
          return finish(r)
        }
        if (r.error === 'refused') refused = true
        else last = r
        void startNext()
      }
      signal.addEventListener('abort', () => finish({ ok: false, error: 'timeout' }), { once: true })
      void startNext()
    })
  }

  private async onModel(model: string, req: AiRequest, signal: AbortSignal): Promise<AiResult> {
    const tries: Try[] = [
      { thinking: true, schema: true, maxOut: 1400 },
      { thinking: false, schema: true, maxOut: 4096 },
      { thinking: false, schema: false, maxOut: 4096 },
    ]
    let t = 0
    let busy = 0
    let last: AiResult = { ok: false, error: 'upstream_error' }
    while (!signal.aborted) {
      const o = await this.once(model, req, signal, tries[t]!)
      last = o.result
      if (o.next === 'done') return last
      if (o.next === 'simpler') {
        if (++t >= tries.length) return last
        continue
      }
      if (!o.busy || busy >= 1) return last
      busy++
      await sleep(1500, signal)
    }
    return { ok: false, error: 'timeout' }
  }

  private async once(model: string, req: AiRequest, outer: AbortSignal, t: Try): Promise<Outcome> {
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [{ text: buildUserContent(req) }]
    if (req.mode === 'voice' && req.audio) parts.push({ inlineData: { mimeType: req.audio.mimeType, data: req.audio.base64 } })
    const note = (what: string) => diag(`gemini ${model} (${t.thinking ? 'thinking' : 'plain'}${t.schema ? ', schema' : ''}): ${what}`)
    const mine = AbortSignal.timeout(req.mode === 'voice' ? TRY_MS + 8000 : TRY_MS)
    const signal = AbortSignal.any([outer, mine])
    const began = Date.now()
    try {
      const resp = await this.client.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: buildSystemInstruction(req),
          responseMimeType: 'application/json',
          ...(t.schema ? { responseJsonSchema: GEMINI_RESPONSE_JSON_SCHEMA } : {}),
          maxOutputTokens: t.maxOut,
          temperature: 0.9,
          ...(t.thinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          safetySettings: safetyFor(req),
          abortSignal: signal,
        },
      })
      const finish = resp.candidates?.[0]?.finishReason
      const blocked = resp.promptFeedback?.blockReason || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT'
      if (blocked) return { result: { ok: false, error: 'refused' }, next: 'done' }
      const text = resp.text
      if (!text) {
        note(`empty reply, finish ${finish ?? '?'}`)
        return { result: { ok: false, error: 'invalid_output' }, next: 'simpler' }
      }
      let raw: unknown
      try {
        raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''))
      } catch {
        note(`reply is not JSON, finish ${finish ?? '?'}, ${text.length} chars`)
        return { result: { ok: false, error: 'invalid_output' }, next: 'simpler' }
      }
      const parsed = parseAiResponse(normalizeModelActions(raw))
      if (!parsed) {
        const keys = raw && typeof raw === 'object' ? Object.keys(raw as object).join(',') : typeof raw
        note(`reply does not fit, fields: ${keys}`)
        return { result: { ok: false, error: 'invalid_output' }, next: 'simpler' }
      }
      note(`answered in ${Date.now() - began} ms`)
      return { result: { ok: true, response: parsed }, next: 'done' }
    } catch (err) {
      if (outer.aborted) return { result: { ok: false, error: 'timeout' }, next: 'done' }
      if (mine.aborted) {
        note('no answer in time')
        return { result: { ok: false, error: 'timeout' }, next: 'other_model' }
      }
      const status = (err as { status?: number }).status
      note(`error ${status ?? ''} ${String((err as Error)?.message ?? '').replace(/\s+/g, ' ').slice(0, 160)}`)
      if (status === 400) return { result: { ok: false, error: 'upstream_error' }, next: 'simpler' }
      if (status === 429) return { result: { ok: false, error: 'rate_limited' }, next: 'other_model', busy: true }
      return { result: { ok: false, error: 'upstream_error' }, next: 'other_model', busy: status === 503 || status === 500 }
    }
  }
}

function diag(line: string) {
  if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') console.warn(`[ai] ${line}`)
}
