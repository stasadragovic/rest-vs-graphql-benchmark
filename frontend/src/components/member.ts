import type { UserRef } from '../types/models'

// numeric: „Korisnik 2“ ide pre „Korisnik 10“
export function compareByName(a: UserRef, b: UserRef): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true })
}

export const joinedFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' })
