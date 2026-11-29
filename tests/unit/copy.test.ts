import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { parseAiResponse, plainDashes } from '../../src/shared/ai'
import { friendly, stateLabel } from '../../src/shared/friendly'

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (statSync(p).isDirectory()) return sourceFiles(p)
    return /\.(ts|tsx)$/.test(n) ? [p] : []
  })
}

function visibleStrings(file: string): string[] {
  const src = readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: string[] = []
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isJsxText(n)) out.push(n.text)
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out
}

describe('app copy', () => {
  it('has no long dashes anywhere on the phone, the glasses or the sign in pages', () => {
    const files = [...sourceFiles('src'), 'server/pages.ts', 'server/app.ts', 'server/google.ts', 'server/tasks.ts']
    const hits = files.flatMap((f) => visibleStrings(f).filter((t) => /[–—]/.test(t)).map((t) => `${f}: ${t.trim().slice(0, 80)}`))
    expect(hits).toEqual([])
  })

  it('does not show setup notes or error codes to people', () => {
    const files = sourceFiles('src/ui')
    const hits = files.flatMap((f) => visibleStrings(f).filter((t) => /docs\/|\.env\b|OAuth|\bSDK\b|stateless|synthetic|proxy/i.test(t)).map((t) => `${f}: ${t.trim().slice(0, 80)}`))
    expect(hits).toEqual([])
    expect(friendly('calendar_session_expired')).toBe('you were signed out, connect again')
    expect(friendly('rate_limited')).not.toContain('_')
    expect(friendly('some_new_code')).toBe('something went wrong')
    expect(stateLabel('not_configured')).toBe('not set up')
  })

  it('turns long dashes from the AI into commas, and keeps number ranges', () => {
    expect(plainDashes('Meeting soon — grab your notes.')).toBe('Meeting soon, grab your notes.')
    expect(plainDashes('Done—nice.')).toBe('Done, nice.')
    expect(plainDashes('10:00–11:00 sync')).toBe('10:00-11:00 sync')
    expect(plainDashes('Wait —')).toBe('Wait')
    expect(plainDashes('A well-known plan')).toBe('A well-known plan')
    const r = parseAiResponse({ dialogue: 'Coffee first — then the slides.', emotion: 'happy', intent: 'chat', actions: [], replySuggestions: ['On it — 5 min'] })
    expect(r?.dialogue).toBe('Coffee first, then the slides.')
    expect(r?.replySuggestions).toEqual(['On it, 5 min'])
  })

  it('keeps a model reply that is a little too long or off-list instead of failing it', () => {
    const long = 'First, grab the budget sheet. ' + 'Then check the numbers with Sam before the sync starts, '.repeat(8)
    const r = parseAiResponse({ dialogue: long, emotion: 'excited', intent: 'smalltalk', actions: [], memoryCandidates: [{ kind: 'x', text: '' }], needsClarification: 'no' })
    expect(r).not.toBeNull()
    expect(r!.dialogue.length).toBeLessThanOrEqual(280)
    expect(r!.dialogue.startsWith('First, grab the budget sheet.')).toBe(true)
    expect(r!.emotion).toBe('idle')
    expect(r!.intent).toBe('chat')
    expect(r!.memoryCandidates).toEqual([])
    expect(r!.needsClarification).toBe(false)
  })
})
