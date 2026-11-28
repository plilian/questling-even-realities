#!/usr/bin/env node
/**
 * Repository policy checks (security and privacy invariants), run by `npm run lint`:
 *  1. No secrets in client code: client must never reference any provider API key / OAuth client secret / VITE_*SECRET/KEY.
 *  2. Provider tokens never written to storage: no localStorage/setLocalStorage of tokens or session handles.
 *  3. No dangerouslySetInnerHTML / eval in the client.
 *  4. No AI/tool path can enable adult mode: enableAdultMode is only called from the consent dialog.
 *  5. Built bundle (if present) contains no secret-looking values from .env.
 *  6. No key or token in any file of the repository (tracked and new files, .env excluded).
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execSync } from 'node:child_process'

const KEY_PATTERNS = [
  [/AIza[0-9A-Za-z_-]{30,}/, 'looks like a Google API key'],
  [/\bAQ\.Ab[0-9A-Za-z_-]{30,}/, 'looks like a Google AI Studio auth key (AQ.…)'],
  [/GOCSPX-[0-9A-Za-z_-]{10,}/, 'looks like a Google OAuth client secret'],
  [/sk-(proj-|ant-|or-)?[0-9A-Za-z_-]{24,}/, 'looks like an OpenAI/Anthropic/OpenRouter key'],
  [/xox[abposr]-[0-9A-Za-z-]{10,}/, 'looks like a Slack token'],
  [/gh[po]_[0-9A-Za-z]{36}/, 'looks like a GitHub token'],
  [/\b\d{8,10}:AA[0-9A-Za-z_-]{30,}/, 'looks like a Telegram bot token'],
]

const errors = []
function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|js|mjs)$/.test(f)) out.push(p)
  }
  return out
}
const client = walk('src')
for (const f of client) {
  const s = readFileSync(f, 'utf8')
  if (/(GEMINI|OPENAI|ANTHROPIC|OPENROUTER)_API_KEY|(GOOGLE|TODOIST|NOTION|SLACK)_CLIENT_SECRET|process\.env/.test(s)) errors.push(`${f}: client code references server secrets/env`)
  if (/import\.meta\.env\.VITE_\w*(SECRET|KEY|TOKEN)/.test(s)) errors.push(`${f}: secret-looking VITE_ variable in client`)
  if (/dangerouslySetInnerHTML|\beval\(|new Function\(/.test(s)) errors.push(`${f}: unsafe HTML/eval`)
  if (/(localStorage|setLocalStorage|kv\.set)\([^)]*(token|handle|access_token|sessionHandle)/i.test(s)) errors.push(`${f}: credential written to storage`)
  if (/enableAdultMode\(/.test(s) && !/(controller\.ts|overlays\.tsx)$/.test(f)) errors.push(`${f}: enableAdultMode called outside the consent dialog`)
}
if (existsSync('dist')) {
  let env = ''
  try {
    env = readFileSync('.env', 'utf8')
  } catch {
    /* no .env */
  }
  const secrets = env
    .split('\n')
    .map((l) => l.split('=').slice(1).join('=').trim())
    .filter((v) => v.length >= 12)
  for (const f of walk('dist')) {
    const s = readFileSync(f, 'utf8')
    for (const v of secrets) if (s.includes(v)) errors.push(`${f}: contains a value from .env`)
    for (const [re, what] of KEY_PATTERNS) if (re.test(s)) errors.push(`${f}: ${what}`)
  }
}
// 6. keys and tokens anywhere in the repository (tracked + untracked-but-not-ignored files)
let repoFiles = []
try {
  repoFiles = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean)
} catch {
  /* not a git checkout */
}
for (const f of repoFiles) {
  if (/\.(png|jpe?g|gif|webp|mp4|woff2?|ehpk|ico|wav|onnx|bin)$/i.test(f) || f === '.env' || f.startsWith('node_modules/')) continue
  let s = ''
  try {
    s = readFileSync(f, 'utf8')
  } catch {
    continue
  }
  for (const [re, what] of KEY_PATTERNS) if (re.test(s)) errors.push(`${f}: ${what}`)
}
if (errors.length) {
  console.error('policy-lint failed:\n' + errors.map((e) => ' - ' + e).join('\n'))
  process.exit(1)
}
console.log(`policy-lint: ${client.length} client files checked, no violations`)
