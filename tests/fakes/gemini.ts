import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

type Mode = 'ok' | 'busy' | 'silent' | 'no_thinking' | 'missing' | 'slow' | 'busy_once'

export class FakeGemini {
  server!: Server
  base = ''
  models: Record<string, Mode> = {}
  calls: Array<{ model: string; thinking: boolean; schema: boolean }> = []
  listCalls = 0
  slowMs = 600
  reply: Record<string, unknown> = { dialogue: 'On it.', emotion: 'happy', intent: 'chat', actions: [], memoryCandidates: [], needsClarification: false, transcript: null, cleanDialogue: null }

  async start(): Promise<void> {
    this.server = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', 'http://x')
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      const send = (status: number, body: unknown) => {
        res.statusCode = status
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(body))
      }
      if (req.method === 'GET' && url.pathname === '/v1beta/models') {
        this.listCalls++
        return send(200, { models: Object.keys(this.models).map((name) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] })) })
      }
      const m = /^\/v1(?:beta)?\/models\/([^:]+):generateContent$/.exec(url.pathname)
      if (req.method === 'POST' && m) {
        const model = decodeURIComponent(m[1]!)
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { generationConfig?: { thinkingConfig?: unknown; responseJsonSchema?: unknown; responseSchema?: unknown } }
        const thinking = !!body.generationConfig?.thinkingConfig
        this.calls.push({ model, thinking, schema: !!(body.generationConfig?.responseJsonSchema ?? body.generationConfig?.responseSchema) })
        const mode = this.models[model] ?? 'missing'
        if (mode === 'missing') return send(404, { error: { code: 404, message: `models/${model} is not found`, status: 'NOT_FOUND' } })
        if (mode === 'busy') return send(503, { error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } })
        if (mode === 'silent') return
        if (mode === 'slow') await new Promise((r) => setTimeout(r, this.slowMs))
        if (mode === 'busy_once' && this.calls.filter((c) => c.model === model).length === 1) return send(503, { error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } })
        if (mode === 'no_thinking' && thinking) return send(400, { error: { code: 400, message: 'Thinking level is not supported for this model.', status: 'INVALID_ARGUMENT' } })
        return send(200, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(this.reply) }] }, finishReason: 'STOP' }] })
      }
      send(404, { error: { code: 404, message: 'not found' } })
    })
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()))
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }
  async stop(): Promise<void> {
    this.server.closeAllConnections?.()
    await new Promise<void>((r) => this.server.close(() => r()))
  }
  reset() {
    this.calls = []
    this.listCalls = 0
    this.models = {}
  }
}
