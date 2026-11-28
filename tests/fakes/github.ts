import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

/** Contract fake of the GitHub REST endpoints Questling uses (/user, /notifications, thread read). TEST DOUBLE only. */
// Built at runtime so secret scanners never see a token-shaped literal in the repository.
export const FAKE_GH_TOKEN = ['ghp', 'FakeTokenForQuestlingTests0123456789abcd'].join('_')
export class FakeGitHub {
  server!: Server
  base = ''
  scopes = 'notifications'
  ignoreWrites = false
  threads: Array<{ id: string; unread: boolean; reason: string; updated_at: string; subject: { title: string; type: string }; repository: { full_name: string } }> = []
  calls: string[] = []
  /** OAuth app (“Sign in with GitHub”) */
  codes = new Set<string>()
  oauthTokens = new Set<string>()
  revoked: string[] = []
  grantScope = 'notifications'
  issueCode() {
    const c = `ghc-${Math.random().toString(36).slice(2)}`
    this.codes.add(c)
    return c
  }
  reset() {
    this.codes.clear()
    this.oauthTokens.clear()
    this.revoked = []
    this.grantScope = 'notifications'
    this.scopes = 'notifications'
    this.ignoreWrites = false
    this.calls = []
    const at = new Date(Date.now() - 600_000).toISOString()
    this.threads = [
      { id: '101', unread: true, reason: 'review_requested', updated_at: at, subject: { title: 'Add billing export (#128)', type: 'PullRequest' }, repository: { full_name: 'acme/web' } },
      { id: '102', unread: true, reason: 'subscribed', updated_at: at, subject: { title: 'Dependabot bump', type: 'PullRequest' }, repository: { full_name: 'acme/web' } },
      { id: '103', unread: true, reason: 'mention', updated_at: at, subject: { title: 'Flaky checkout test', type: 'Issue' }, repository: { full_name: 'acme/api' } },
      { id: '104', unread: false, reason: 'assign', updated_at: at, subject: { title: 'Old assignment', type: 'Issue' }, repository: { full_name: 'acme/api' } },
    ]
  }
  async start() {
    this.server = createServer((req, res) => {
      const send = (status: number, j?: unknown, headers: Record<string, string> = {}) => {
        res.writeHead(status, { 'content-type': 'application/json', ...headers })
        res.end(j === undefined ? '' : JSON.stringify(j))
      }
      this.calls.push(`${req.method} ${req.url}`)
      const basicOk = req.headers.authorization === `Basic ${Buffer.from('gh-client:gh-secret').toString('base64')}`
      if (req.url === '/login/oauth/access_token' && req.method === 'POST') {
        let raw = ''
        req.on('data', (c) => (raw += c))
        req.on('end', () => {
          const p = new URLSearchParams(raw)
          if (p.get('client_id') !== 'gh-client' || p.get('client_secret') !== 'gh-secret') return send(200, { error: 'incorrect_client_credentials' })
          if (!this.codes.delete(p.get('code') ?? '')) return send(200, { error: 'bad_verification_code' })
          if (p.get('redirect_uri') !== 'http://app.test/api/auth/github/callback') return send(200, { error: 'redirect_uri_mismatch' })
          const t = ['gho', `${Math.random().toString(36).slice(2)}${'x'.repeat(30)}`].join('_')
          this.oauthTokens.add(t)
          send(200, { access_token: t, scope: this.grantScope, token_type: 'bearer' })
        })
        return
      }
      const del = (req.url ?? '').match(/^\/applications\/gh-client\/token$/)
      if (del && req.method === 'DELETE') {
        if (!basicOk) return send(401, { message: 'Requires authentication' })
        let raw = ''
        req.on('data', (c) => (raw += c))
        req.on('end', () => {
          const t = JSON.parse(raw || '{}').access_token as string
          if (!this.oauthTokens.delete(t)) return send(404, { message: 'Not Found' })
          this.revoked.push(t)
          send(204)
        })
        return
      }
      const bearer = String(req.headers.authorization ?? '').replace(/^Bearer /, '')
      if (bearer !== FAKE_GH_TOKEN && !this.oauthTokens.has(bearer)) return send(401, { message: 'Bad credentials' })
      if (req.headers['x-github-api-version'] !== '2026-03-10') return send(400, { message: 'bad version' })
      const url = req.url ?? ''
      if (url === '/user') return send(200, { login: 'octo-tester', id: 1 }, { 'x-oauth-scopes': this.scopes })
      if (url.startsWith('/notifications?')) return send(200, this.threads)
      const m = url.match(/^\/notifications\/threads\/(\d+)$/)
      if (m) {
        const t = this.threads.find((x) => x.id === m[1])
        if (!t) return send(404, { message: 'Not Found' })
        if (req.method === 'PATCH') {
          if (!this.ignoreWrites) t.unread = false
          return send(205)
        }
        return send(200, t)
      }
      return send(404, { message: 'Not Found' })
    })
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', () => r()))
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }
  async stop() {
    await new Promise<void>((r) => this.server.close(() => r()))
  }
}
