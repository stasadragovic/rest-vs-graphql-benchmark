export const PRIORITIES: Record<number, { label: string; badge: string; border: string }> = {
  1: { label: 'High', badge: 'bg-primary-dark text-white', border: 'border-l-primary' },
  2: { label: 'Medium', badge: 'bg-sand text-charcoal', border: 'border-l-sand' },
  3: { label: 'Low', badge: 'bg-muted-light text-charcoal ring-1 ring-muted ring-inset', border: 'border-l-muted' },
}

export function priorityStyle(priority: number) {
  return PRIORITIES[priority] ?? PRIORITIES[2]
}
