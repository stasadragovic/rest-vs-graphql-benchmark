import { Link } from 'react-router'
import { STATUS_LABELS, TASK_STATUSES, type AssignedTask, type TaskStatus } from '../types/models'
import PriorityBadge from './PriorityBadge'
import { priorityStyle } from './priority'

const dueDateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })

interface MyTaskCardProps {
  task: AssignedTask
  onMove: (status: TaskStatus) => void
}

export default function MyTaskCard({ task, onMove }: MyTaskCardProps) {
  return (
    <article
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(task.id))}
      className={`cursor-grab space-y-2 rounded-lg border border-l-4 border-muted/50 bg-white p-3 shadow-sm transition hover:shadow-md active:cursor-grabbing ${priorityStyle(task.priority).border}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link to={`/tasks/${task.id}`} draggable={false} className="text-sm font-semibold text-black hover:text-primary-dark">
          {task.title}
        </Link>
        <PriorityBadge priority={task.priority} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-black/70">
          {task.dueDate ? dueDateFormat.format(new Date(task.dueDate)) : <span className="italic text-black/40">No due date</span>}
        </span>
        <select
          aria-label={`Status of ${task.title}`}
          value={task.status}
          onChange={(e) => onMove(e.target.value as TaskStatus)}
          className="rounded-md border border-muted bg-white px-1.5 py-0.5 font-medium outline-none focus:border-primary"
        >
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
    </article>
  )
}
