import type { TaskSummary, UserRef } from '../types/models'

// Ključ za filter: id zaduženog, ili 'unassigned' za zadatke bez zaduženog (isto se piše i u URL)
export type AssigneeKey = number | 'unassigned'

export const assigneeKeyOf = (task: TaskSummary): AssigneeKey => task.assignee?.id ?? 'unassigned'

export interface AssigneeOption {
  key: AssigneeKey
  label: string
  user: UserRef | null
  count: number
}

// Samo korisnici koji imaju zadatke u projektu: prijavljeni korisnik prvi, pa „Unassigned“, pa ostali po imenu
export function buildAssigneeOptions(tasks: TaskSummary[], currentUserId: number | undefined): AssigneeOption[] {
  const users = new Map<number, AssigneeOption>()
  let unassigned = 0
  for (const task of tasks) {
    if (!task.assignee) {
      unassigned++
      continue
    }
    const option = users.get(task.assignee.id)
    if (option) option.count++
    else users.set(task.assignee.id, { key: task.assignee.id, label: task.assignee.name, user: task.assignee, count: 1 })
  }

  const me = currentUserId === undefined ? undefined : users.get(currentUserId)
  users.delete(currentUserId ?? -1)
  // numeric: „Korisnik 2“ ide pre „Korisnik 10“
  const others = [...users.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))

  return [
    ...(me ? [{ ...me, label: 'You' }] : []),
    ...(unassigned > 0 ? [{ key: 'unassigned' as const, label: 'Unassigned', user: null, count: unassigned }] : []),
    ...others,
  ]
}
