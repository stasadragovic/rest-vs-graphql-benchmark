import { priorityStyle } from './priority'

export default function PriorityBadge({ priority }: { priority: number }) {
  const { label, badge } = priorityStyle(priority)
  return (
    <span className={`rounded-md px-2 py-0.5 text-xs font-bold tracking-wide uppercase ${badge}`}>{label}</span>
  )
}
