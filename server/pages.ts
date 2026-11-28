function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

const STYLE = `
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#101410;color:#E5DFC7;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:420px;padding:28px;margin:20px;background:#19251D;border:2px solid #2c3d31;border-radius:14px}
h1{font-size:22px;margin:0 0 4px;color:#D7B875;letter-spacing:.02em}
.motto{margin:0 0 18px;color:#9fb3a4;font-size:13px}
p{margin:0 0 14px}
ul{margin:0 0 16px;padding-left:20px}
input{width:100%;box-sizing:border-box;font:600 22px/1 ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;padding:12px;border-radius:10px;border:2px solid #75D89A;background:#101410;color:#E5DFC7;text-align:center}
button{margin-top:14px;width:100%;padding:13px;border:0;border-radius:10px;background:#75D89A;color:#101410;font-weight:700;font-size:16px;cursor:pointer}
.small{font-size:13px;color:#9fb3a4}
a.btn{display:block;box-sizing:border-box;text-align:center;text-decoration:none;padding:13px;border-radius:10px;background:#75D89A;color:#101410;font-weight:700;font-size:16px}
button.ghost{background:transparent;border:2px solid #75D89A;color:#75D89A}
.ok{color:#75D89A}.err{color:#ff9b85}`

export function linkPage(code: string, configured: boolean): string {
  const action = code
    ? `<p>Your code: <b>${esc(code)}</b></p>
<a class="btn" href="/api/auth/start?code=${encodeURIComponent(code)}">Continue</a>
<p class="small" style="margin-top:14px">Not your code? Type the one shown in Questling:</p>
<form method="GET" action="/api/auth/start"><input name="code" placeholder="ABCD-1234" maxlength="9" autocomplete="off" required><button type="submit" class="ghost">Use this code</button></form>`
    : `<form method="GET" action="/api/auth/start"><input name="code" placeholder="ABCD-1234" maxlength="9" autocomplete="off" required><button type="submit">Continue</button></form>`
  const body = configured
    ? `<p>Connect your account to Questling.</p>
${action}
<p class="small" style="margin-top:18px">What Questling can do once connected:</p>
<ul class="small"><li><b>Calendar</b>: see the titles and times of your own events, add focus blocks and move your own events.</li><li><b>Tasks</b> (Todoist, Notion, Google Tasks): see open tasks and mark one done.</li><li><b>Gmail</b>: see the sender and subject of unread mail, never the text, and send a reply.</li><li><b>Slack</b>: see messages that mention you and reply in that thread.</li><li><b>Telegram</b>: see messages sent to the bot and reply.</li></ul>
<p class="small">Questling asks you before it changes anything or sends a message. It never deletes anything or invites anyone. Your sign in is kept in memory for a few hours and never saved to a database.</p>`
    : `<p class="err">No accounts can be connected on this server yet.</p>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questling · Connect</title><style>${STYLE}</style></head><body><main><h1>Questling</h1><p class="motto">A little companion. A bigger adventure.</p>${body}</main></body></html>`
}

export function resultPage(ok: boolean, message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questling · Connect</title><style>${STYLE}</style></head><body><main><h1>Questling</h1><p class="motto">A little companion. A bigger adventure.</p><p class="${ok ? 'ok' : 'err'}">${esc(message)}</p><p class="small">You can close this tab.</p></main></body></html>`
}

export function githubPage(code: string, error?: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questling · GitHub</title><style>${STYLE}
input.tok{font:14px/1.3 ui-monospace,monospace;letter-spacing:0;text-transform:none;text-align:left}ol{margin:0 0 14px;padding-left:20px}li{margin-bottom:6px}</style></head><body><main><h1>Questling · GitHub</h1><p class="motto">A little companion. A bigger adventure.</p>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<ol class="small"><li>On github.com open <b>Settings → Developer settings → Personal access tokens → Tokens (classic) → Generate new token (classic)</b>.</li><li>Name it “Questling”, pick a short expiration and tick <b>only</b> the <b>notifications</b> scope.</li><li>Paste the token below.</li></ol>
<p class="small">GitHub's notifications API accepts only classic tokens; with just the notifications scope Questling can list your notifications (repository, title, reason) and mark one read after you confirm. Nothing else. The token stays in this server's memory for at most 12 hours.</p>
<form method="POST" action="/api/auth/github"><input type="hidden" name="code" value="${esc(code)}"><input class="tok" type="password" name="token" placeholder="ghp_…" autocomplete="off" spellcheck="false" required><button type="submit">Connect GitHub</button></form></main></body></html>`
}

export function telegramSharedPage(code: string, botUsername: string): string {
  const start = code.replace(/[^A-Za-z0-9_-]/g, '')
  const href = `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(start)}`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questling · Telegram</title><style>${STYLE}a.btn{display:block;text-align:center;text-decoration:none}ol{margin:0 0 14px;padding-left:20px}li{margin-bottom:6px}</style></head><body><main><h1>Questling · Telegram</h1><p class="motto">A little companion. A bigger adventure.</p>
<ol class="small"><li>Tap the button. Telegram opens a chat with <b>@${esc(botUsername)}</b>.</li><li>Tap <b>Start</b>. The bot answers “Connected to Questling ✓” and the app links itself.</li><li><b>Optional, your private chats:</b> in Telegram open <b>Settings → Telegram Business → Chatbots</b>, add <b>@${esc(botUsername)}</b>, pick the chats it may see and allow <b>Reply to messages</b>. Questling then replies as you, only after you confirm each reply.</li><li><b>Optional, channel digest:</b> add <b>@${esc(botUsername)}</b> to a channel (as admin) or a group.</li></ol>
<a class="btn" href="${esc(href)}"><button type="button">Open Telegram and tap Start</button></a>
<p class="small">Code: <b>${esc(code)}</b>. Questling keeps your messages only in this server's memory (at most 3 days) and never stores them.</p></main></body></html>`
}

export function telegramPage(code: string, error?: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Questling · Telegram</title><style>${STYLE}
input.tok{font:14px/1.3 ui-monospace,monospace;letter-spacing:0;text-transform:none;text-align:left}ol{margin:0 0 14px;padding-left:20px}li{margin-bottom:6px}</style></head><body><main><h1>Questling · Telegram</h1><p class="motto">A little companion. A bigger adventure.</p>
${error ? `<p class="err">${esc(error)}</p>` : ''}
<ol class="small"><li>In Telegram, open <b>@BotFather</b>, send <b>/newbot</b> and follow the steps. Use a new bot just for Questling.</li><li>Copy the token BotFather gives you and paste it below.</li><li><b>Optional, your own private chats:</b> in BotFather open <b>/mybots</b> → your bot → <b>Bot Settings → Business Mode → Turn on</b>. Then in Telegram go to <b>Settings → Telegram Business → Chatbots</b>, add your bot, pick the chats it may see and allow <b>Reply to messages</b>.</li></ol>
<p class="small">Without step 3, Questling sees messages sent to your bot and group messages that mention it, and replies come from the bot. With it, Questling sees the private chats you allowed and replies as you, only after you confirm each reply. The token stays in this server's memory for at most 12 hours and is never shown to the app.</p>
<form method="POST" action="/api/auth/telegram"><input type="hidden" name="code" value="${esc(code)}"><input class="tok" type="password" name="token" placeholder="123456789:AA…" autocomplete="off" spellcheck="false" required><button type="submit">Connect Telegram</button></form></main></body></html>`
}
