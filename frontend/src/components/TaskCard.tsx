import { Link } from 'react-router'
import { STATUS_LABELS, TASK_STATUSES, type TaskStatus, type TaskSummary } from '../types/models'
import Avatar from './Avatar'
import PriorityBadge from './PriorityBadge'
import { priorityStyle } from './priority'

interface TaskCardProps {
  task: TaskSummary
  onMove: (status: TaskStatus) => void
}

export default function TaskCard({ task, onMove }: TaskCardProps) {
  return (
    <article
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', String(task.id))}
      className={`relative cursor-grab space-y-3 rounded-lg border border-l-4 border-muted/50 bg-white p-3 shadow transition hover:-translate-y-0.5 hover:shadow-lg active:cursor-grabbing ${priorityStyle(task.priority).border}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-black">
          {/* draggable={false}: prevlači se kartica, a ne link */}
          <Link to={`/tasks/${task.id}`} draggable={false} className="after:absolute after:inset-0 hover:text-primary-dark">
            {task.title}
          </Link>
        </h3>
        <PriorityBadge priority={task.priority} />
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        {task.assignee ? (
          <span className="flex min-w-0 items-center gap-1.5 text-black/80">
            <Avatar name={task.assignee.name} />
            <span className="truncate">{task.assignee.name}</span>
          </span>
        ) : (
          <span className="italic text-black/50">Unassigned</span>
        )}
        <select
          aria-label={`Status of ${task.title}`}
          value={task.status}
          onChange={(e) => onMove(e.target.value as TaskStatus)}
          className="relative rounded-md border border-muted bg-white px-1.5 py-0.5 font-medium outline-none focus:border-primary"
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
