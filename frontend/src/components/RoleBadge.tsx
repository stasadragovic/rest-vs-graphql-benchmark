import { ROLE_LABELS, type ProjectRole } from '../types/models'

export default function RoleBadge({ role }: { role: ProjectRole }) {
  return (
    <span
      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-bold ${
        role === 'MANAGER' ? 'bg-primary-light text-primary-dark' : 'bg-muted-light text-charcoal'
      }`}
    >
      {ROLE_LABELS[role]}
    </span>
  )
}
