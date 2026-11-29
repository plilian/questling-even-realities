import { describe, expect, it } from 'vitest'
import { localReply, meetingCommand } from '../../src/app/localAssistant'
import { tzMismatchNote } from '../../src/shared/time'
import type { AiContext } from '../../src/shared/ai'

const ctx = (over: Partial<AiContext> = {}): AiContext => ({
  nowLocal: '2026-11-28T21:58',
  weekday: 'Sat',
  tz: 'Europe/Istanbul',
  level: 1,
  quests: [],
  completedToday: [],
  calendar: { events: [], freeSlots: [], fetchedMinutesAgo: 0 },
  memory: [],
  recentTurns: [],
  messages: [],
  replyingTo: null,
  documents: [],
  ...over,
})

describe('simple commands that work without the AI', () => {
  it('adds a meeting to the calendar from one plain sentence (still a proposal to confirm)', () => {
    const r = localReply('Put a 30 minute meeting called "Budget sync with Sam" on my calendar today at 22:12.', 'optimist', ctx())
    expect(r.actions).toEqual([{ type: 'propose_calendar_event', title: 'Budget sync with Sam', startLocal: '2026-11-28T22:12', durationMinutes: 30 }])
    const named = localReply('Add a call named Dentist at 9:30 for 1 hour', 'optimist', ctx())
    expect(named.actions).toEqual([{ type: 'propose_calendar_event', title: 'Dentist', startLocal: '2026-11-29T09:30', durationMinutes: 60 }])
    const late = localReply('Put a 30 minute meeting called "Budget sync with Sam" on my calendar tomorrow at 00:03.', 'optimist', ctx({ nowLocal: '2026-11-28T23:49' }))
    expect(late.actions[0]).toMatchObject({ startLocal: '2026-11-29T00:03' })
    const next = localReply('Add a meeting called "Review" tomorrow at 15:00', 'optimist', ctx({ nowLocal: '2026-11-28T10:00' }))
    expect(next.actions[0]).toMatchObject({ startLocal: '2026-11-29T15:00' })
  })

  it('reads the day and the time the way they were said', () => {
    const at = (text: string, nowLocal: string) => meetingCommand(text, nowLocal)?.startLocal ?? null
    expect(at('Put a 30 minute meeting called "Budget sync with Sam" on my calendar today at 00:20.', '2026-11-29T00:06')).toBe('2026-11-29T00:20')
    expect(at('Put a meeting called "Budget sync with Sam" on my calendar today at 00:08.', '2026-11-28T23:53')).toBe('2026-11-29T00:08')
    expect(at('Please add a 30 minute calendar event called "Budget sync with Sam" on 2026-11-30 at 00:20.', '2026-11-29T00:06')).toBe('2026-11-30T00:20')
    expect(at('Add a call named Dentist tonight at 9', '2026-11-29T10:00')).toBe('2026-11-29T21:00')
    expect(at('Add a meeting called "Standup" today at 09:00', '2026-11-29T15:00')).toBeNull()
    expect(at('Schedule a call named Dentist next Friday at 10:00', '2026-11-29T15:00')).toBeNull()
    expect(at('Book a meeting called Review on 3/12 at 10:00', '2026-11-29T15:00')).toBeNull()
    expect(at('Add a meeting called "Friday demo prep" tomorrow at 14:30', '2026-11-29T15:00')).toBe('2026-11-30T14:30')
    expect(meetingCommand('Add a meeting called "Sync" at 15:30', '2026-11-29T10:00')).toMatchObject({ exact: true, durationMinutes: 30 })
    expect(meetingCommand('Add a meeting called "Sync" at three', '2026-11-29T10:00')).toMatchObject({ exact: false, startLocal: '2026-11-29T15:00' })
    expect(meetingCommand('what is on my calendar at 3', '2026-11-29T10:00')).toBeNull()
  })

  it('asks for the time, and says so when the calendar is not connected', () => {
    expect(localReply('Schedule a meeting called "Sync" at noonish', 'optimist', ctx()).actions).toEqual([])
    const off = localReply('Add a meeting called "Sync" at 15:00', 'optimist', ctx({ calendar: null }))
    expect(off.actions).toEqual([])
    expect(off.dialogue).toMatch(/Camp/)
  })

  it('still creates quests and answers about the calendar as before', () => {
    expect(localReply('create a quest to send the invoice before 5', 'optimist', ctx()).actions[0]).toMatchObject({ type: 'create_local_quest', title: 'Send the invoice' })
    expect(localReply('what is on my calendar', 'optimist', ctx()).intent).toBe('calendar_query')
  })
})

describe('a calendar set to another time zone', () => {
  const now = Date.UTC(2026, 10, 28, 19, 0)
  it('is explained in one sentence, with the difference', () => {
    const note = tzMismatchNote(now, 'Europe/Istanbul', 'Asia/Tehran')
    expect(note).toMatch(/set to Tehran time/)
    expect(note).toMatch(/30 min later than this Istanbul clock/)
    expect(tzMismatchNote(now, 'Europe/Istanbul', 'America/New_York')).toMatch(/8 h earlier/)
  })
  it('says nothing when they agree or the zone is unknown', () => {
    expect(tzMismatchNote(now, 'Europe/Istanbul', 'Europe/Istanbul')).toBeNull()
    expect(tzMismatchNote(now, 'Europe/Istanbul', 'Europe/Moscow')).toBeNull()
    expect(tzMismatchNote(now, 'Europe/Istanbul', null)).toBeNull()
    expect(tzMismatchNote(now, 'Europe/Istanbul', 'Not/AZone')).toBeNull()
  })
})

describe('one of something is singular', () => {
  it('companion lines do not say “1 quests”', async () => {
    const { fill } = await import('../../src/companion/dialogue')
    expect(fill('Ready for a new adventure? {count} quests today!', { count: 1 })).toBe('Ready for a new adventure? 1 quest today!')
    expect(fill('{count} missions await. Choose your objective.', { count: 1 })).toBe('1 mission awaits. Choose your objective.')
    expect(fill('{count} overdue quests. Pick one.', { count: 1 })).toBe('1 overdue quest. Pick one.')
    expect(fill('“{quest}” postponed {count} times.', { count: 1, quest: 'Taxes' })).toBe('“Taxes” postponed 1 time.')
    expect(fill('{count} missions await. Choose your objective.', { count: 3 })).toBe('3 missions await. Choose your objective.')
    expect(fill('Start in 11 quests', { count: 11 })).toBe('Start in 11 quests')
  })
})

describe('a clock time just before midnight', () => {
  it('“today at 00:08” asked at 23:53 becomes the 00:08 that is coming (still shown for confirmation)', async () => {
    const { proposalFromAction } = await import('../../src/app/proposals')
    const { defaultSave } = await import('../../src/storage/save')
    const { parseLocalDateTime, formatDateTime } = await import('../../src/shared/time')
    const tz = 'Europe/Istanbul'
    const now = parseLocalDateTime('2026-11-28T23:53', tz)!
    const base = { save: defaultSave(), now, tz, refs: { quests: {}, events: {}, messages: {} }, events: [], calendarConnected: true, calendarLabel: 'Google Calendar · primary', source: 'ai' as const }
    const p = proposalFromAction({ type: 'propose_calendar_event', title: 'Budget sync with Sam', startLocal: '2026-11-28T00:08', durationMinutes: 30 }, base)
    expect(typeof p).toBe('object')
    const start = (p as { params: { start: number } }).params.start
    expect(formatDateTime(start, tz)).toMatch(/29 Nov/)
    expect(start - now).toBe(15 * 60_000)
    expect(proposalFromAction({ type: 'propose_calendar_event', title: 'Old', startLocal: '2026-11-28T09:00', durationMinutes: 30 }, base)).toBe('start_in_past')
    expect(proposalFromAction({ type: 'propose_calendar_event', title: 'Old', startLocal: '2026-11-20T00:08', durationMinutes: 30 }, base)).toBe('start_in_past')
  })
})
