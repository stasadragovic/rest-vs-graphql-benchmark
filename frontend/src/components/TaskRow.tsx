import { Link } from 'react-router'
import { STATUS_LABELS, TASK_STATUSES, type AssignedTask, type TaskStatus } from '../types/models'
import PriorityBadge from './PriorityBadge'
import { priorityStyle } from './priority'

const dueDateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })

interface TaskRowProps {
  task: AssignedTask
  onMove: (status: TaskStatus) => void
}

export default function TaskRow({ task, onMove }: TaskRowProps) {
  return (
    <li
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 border-l-4 bg-white px-4 py-2.5 transition hover:bg-primary-light/50 sm:flex-nowrap ${priorityStyle(task.priority).border}`}
    >
      <div className="min-w-0 flex-1 basis-full sm:basis-auto">
        <Link to={`/tasks/${task.id}`} className="block truncate text-sm font-semibold text-black hover:text-primary-dark">
          {task.title}
        </Link>
        <Link to={`/projects/${task.project.id}`} className="text-xs text-black/60 hover:text-primary-dark hover:underline">
          {task.project.name}
        </Link>
      </div>
      <PriorityBadge priority={task.priority} />
      <span className="shrink-0 text-xs whitespace-nowrap text-black/70">
        {task.dueDate ? dueDateFormat.format(new Date(task.dueDate)) : <span className="italic text-black/40">No due date</span>}
      </span>
      <select
        aria-label={`Status of ${task.title}`}
        value={task.status}
        onChange={(e) => onMove(e.target.value as TaskStatus)}
        className="ml-auto shrink-0 rounded-md border border-muted bg-white px-1.5 py-0.5 text-xs font-medium outline-none focus:border-primary sm:ml-0"
      >
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </li>
  )
}
