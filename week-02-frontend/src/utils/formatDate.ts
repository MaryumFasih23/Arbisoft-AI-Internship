const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

// Formats an ISO date as a short clock time, such as 9:14 AM.
export function formatTime(isoDate: string) {
  return timeFormat.format(new Date(isoDate))
}

// Formats an ISO date as Today, Yesterday or a short date for day dividers.
export function formatDay(isoDate: string, now = new Date()) {
  const date = new Date(isoDate)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)

  if (date.toDateString() === now.toDateString()) return 'Today'
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return dayFormat.format(date)
}
