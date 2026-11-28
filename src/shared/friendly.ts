const EXACT: Record<string, string> = {
  offline: 'no connection',
  network: 'no connection',
  request_failed: 'no connection',
  session_failed: 'no connection',
  timeout: 'it took too long',
  rate_limited: 'too many requests, try again in a minute',
  daily_budget_exhausted: 'the AI is done for today',
  ai_not_configured: 'the AI is not set up',
  ai_refused: 'the AI said no',
  access_token_required: 'please reload the app',
  invalid_access_code: 'that access code is wrong',
  link_code_invalid_or_expired: 'that code has expired',
  too_many_pending_links: 'too many tries, wait a minute',
  calendar_not_connected: 'Calendar is not connected',
  tasks_not_connected: 'not connected',
  notes_need_notion: 'connect Notion first',
  digest_needs_telegram: 'connect Telegram first',
  event_not_found: 'that event is gone',
  event_changed_since_proposal: 'the event changed in the meantime',
  message_not_found: 'that message is gone',
  task_not_found: 'that task is gone',
  start_in_past: 'that time has already passed',
  start_out_of_range: 'that time is too far away',
  duration_too_long: 'that is too long',
  invalid_duration: 'that length does not work',
  reply_permission_missing: 'replies were not allowed when you connected',
  reply_address_missing: 'there is no address to reply to',
  outgoing_message_must_be_clean: 'the reply has words you would not send',
  reply_must_be_clean: 'the reply has words you would not send',
  telegram_reply_window_closed: 'Telegram only allows a reply within 24 hours',
  notion_source_not_selected: 'pick at least one Notion page when you connect',
  github_scope_missing: 'the GitHub token needs the notifications scope',
  expired: 'it expired',
  already_completed: 'it is already done',
  empty_reply: 'the reply is empty',
  empty_update: 'nothing to change',
  invalid_deadline: 'that deadline does not work',
  invalid_start: 'that start time does not work',
  missing_title: 'it needs a title',
  no_free_time_found: 'there is no free time for it',
  quest_changed: 'the quest changed in the meantime',
  quest_closed: 'that quest is already closed',
  quest_missing: 'that quest is gone',
  reply_not_allowed: 'replies are not allowed here',
  reply_too_long: 'the reply is too long',
  start_too_far: 'that time is too far away',
  too_many_blocks: 'that is too many blocks at once',
  unknown_event_ref: 'that event is not on your calendar',
  unknown_message_ref: 'that message is not in your inbox',
  unknown_quest_ref: 'that quest is not in your journal',
  malformed_response: 'the answer came back broken',
  unverified_result: 'the change could not be confirmed',
  calendar_write_failed: 'Calendar did not take the change',
}

export function friendly(code: string | null | undefined): string {
  if (!code) return 'something went wrong'
  if (EXACT[code]) return EXACT[code]
  if (code.endsWith('_session_expired')) return 'you were signed out, connect again'
  if (code.endsWith('_permission_missing')) return 'permission was not given'
  if (code.endsWith('_rate_limited')) return 'too many requests, try again in a minute'
  if (code.endsWith('_timeout')) return 'it took too long'
  if (code.endsWith('_unreachable') || code.endsWith('_unavailable')) return 'the service did not answer'
  if (code.endsWith('_unverified') || code.endsWith('_mismatch')) return 'the change could not be confirmed'
  if (code.endsWith('_not_configured')) return 'this is not set up yet'
  return 'something went wrong'
}

const STATES: Record<string, string> = {
  connected: 'connected',
  disconnected: 'not connected',
  not_configured: 'not set up',
  expired: 'signed out',
  permission_missing: 'no permission',
  unavailable: 'offline',
  linking: 'connecting',
  demo: 'demo',
}

export function stateLabel(state: string): string {
  return STATES[state] ?? state.replace(/_/g, ' ')
}
