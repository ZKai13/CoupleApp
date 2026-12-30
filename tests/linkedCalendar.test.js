import { test } from 'node:test'
import assert from 'node:assert/strict'
import ICAL from 'ical.js'
import { calendarName, expandCalendar, readUrl } from '../supabase/functions/calendar-sync/expand.js'

const wrap = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', 'X-WR-CALNAME:me@example.com',
  'BEGIN:VTIMEZONE', 'TZID:Asia/Kuala_Lumpur', 'BEGIN:STANDARD', 'TZOFFSETFROM:+0800', 'TZOFFSETTO:+0800', 'TZNAME:+08', 'DTSTART:19700101T000000', 'END:STANDARD', 'END:VTIMEZONE',
  ...events.flatMap((e) => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const run = (text, from = '2027-01-01', to = '2027-02-01') => expandCalendar(ICAL, text, Date.parse(from), Date.parse(to))
const KL = 'TZID=Asia/Kuala_Lumpur'

test('每星期上课:排出每一次,停课的不算、改时间的照新的', () => {
  const out = run(wrap(
    ['UID:c', `DTSTART;${KL}:20261104T100000`, `DTEND;${KL}:20261104T120000`, 'RRULE:FREQ=WEEKLY;BYDAY=WE', `EXDATE;${KL}:20270113T100000`, 'SUMMARY:Data Structures'],
    ['UID:c', `RECURRENCE-ID;${KL}:20270120T100000`, `DTSTART;${KL}:20270121T150000`, `DTEND;${KL}:20270121T170000`, 'SUMMARY:Replacement'],
  ))
  assert.deepEqual(out.map((e) => [e.title, e.starts_at]), [
    ['Data Structures', '2027-01-06T02:00:00.000Z'],
    ['Replacement', '2027-01-21T07:00:00.000Z'],
    ['Data Structures', '2027-01-27T02:00:00.000Z'],
  ])
  assert.equal(out[0].ends_at, '2027-01-06T04:00:00.000Z')
})

test('单独一件(UTC)、整天的(结束日不包含)、范围外的不放', () => {
  const out = run(wrap(
    ['UID:a', 'DTSTART:20270106T020000Z', 'DTEND:20270106T030000Z', 'SUMMARY:剪头发'],
    ['UID:b', 'DTSTART;VALUE=DATE:20270108', 'DTEND;VALUE=DATE:20270111', 'SUMMARY:槟城', 'TRANSP:TRANSPARENT'],
    ['UID:o', 'DTSTART;VALUE=DATE:20270109', 'SUMMARY:生日'],
    ['UID:x', 'DTSTART:20260106T020000Z', 'DTEND:20260106T030000Z', 'SUMMARY:很久以前'],
  ))
  assert.deepEqual(out, [
    { title: '剪头发', busy: true, is_private: false, id: 'a/1799200800000', starts_at: '2027-01-06T02:00:00.000Z', ends_at: '2027-01-06T03:00:00.000Z' },
    { title: '槟城', busy: false, is_private: false, id: 'b/2027-01-08', first_day: '2027-01-08', last_day: '2027-01-10' },
    { title: '生日', busy: true, is_private: false, id: 'o/2027-01-09', first_day: '2027-01-09', last_day: '2027-01-09' },
  ])
})

test('取消的、自己按"不去"的不放;私人的有记号', () => {
  const time = ['DTSTART:20270106T020000Z', 'DTEND:20270106T030000Z']
  const out = run(wrap(
    ['UID:1', ...time, 'STATUS:CANCELLED', 'SUMMARY:取消'],
    ['UID:2', ...time, 'ATTENDEE;PARTSTAT=DECLINED:mailto:me@example.com', 'SUMMARY:不去'],
    ['UID:3', ...time, 'ATTENDEE;PARTSTAT=DECLINED:mailto:other@example.com', 'CLASS:PRIVATE', 'SUMMARY:看医生'],
  ))
  assert.deepEqual(out.map((e) => [e.title, e.is_private]), [['看医生', true]])
})

test('不是日历的内容会出错', () => {
  assert.throws(() => run('<html>not a calendar</html>'))
})

test('只收 Google、iCloud 的日历网址,自己认出是哪一家', () => {
  const google = 'https://calendar.google.com/calendar/ical/me%40gmail.com/private-abc123/basic.ics'
  assert.deepEqual(readUrl(` ${google}\n`), { source: 'google', url: google })
  assert.deepEqual(readUrl(google.replace('https', 'webcal')), { source: 'google', url: google })
  const icloud = 'https://p101-caldav.icloud.com/published/2/MTIzNDU2Nzg5_a-B'
  assert.deepEqual(readUrl(icloud.replace('https', 'webcal')), { source: 'icloud', url: icloud })
  for (const bad of ['', null, 'https://evil.com/calendar/ical/a/private-b/basic.ics', 'http://calendar.google.com/calendar/ical/a/private-b/basic.ics', 'https://calendar.google.com@evil.com/calendar/ical/a/public/basic.ics', 'https://calendar.google.com/calendar/u/0/r', 'https://calendar.google.com/calendar/embed?src=a', 'https://p1-caldav.icloud.com.evil.com/published/2/abc'])
    assert.equal(readUrl(bad), null, String(bad))
})

test('日历的名字:换行接起来、去掉反斜线;主要的那个是 email,不用', () => {
  assert.equal(calendarName('BEGIN:VCALENDAR\r\nX-WR-CALNAME:Group\r\n  Work\\, A\r\nEND:VCALENDAR'), 'Group Work, A')
  assert.equal(calendarName('X-WR-CALNAME;VALUE=TEXT:上课\r\n'), '上课')
  assert.equal(calendarName(wrap()), '')
  assert.equal(calendarName('BEGIN:VCALENDAR'), '')
})
