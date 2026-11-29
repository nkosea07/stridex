import type { Registration } from '@/types'

const INACTIVE_ENTRY_STATUSES = new Set(['cancelled', 'rejected', 'finished', 'dnf', 'dns', 'disqualified'])

function localToday() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function nextRace(entries: Registration[], today = localToday()) {
  return entries
    .filter((entry) => entry.raceDate && entry.raceDate >= today && !INACTIVE_ENTRY_STATUSES.has(entry.status))
    .sort((a, b) => (a.raceDate ?? '').localeCompare(b.raceDate ?? ''))[0] ?? null
}
