import { useTaskDrop } from '../hooks/useTaskDrop'
import { STATUS_LABELS, type AssignedTask, type TaskStatus } from '../types/models'
import MyTaskCard from './MyTaskCard'
import { STATUS_HEADERS } from './status'

interface ProjectStatusColumnProps {
  status: TaskStatus
  tasks: AssignedTask[]
  // Svi zadaci ovog projekta – kartica iz drugog projekta se ovde ne prihvata
  projectTaskIds: number[]
  onMove: (taskId: number, status: TaskStatus) => void
}

export default function ProjectStatusColumn({ status, tasks, projectTaskIds, onMove }: ProjectStatusColumnProps) {
  const { dragOver, dropProps } = useTaskDrop((taskId) => {
    if (projectTaskIds.includes(taskId)) onMove(taskId, status)
  })

  return (
    <div
      {...dropProps}
      className={`overflow-hidden rounded-lg transition ${dragOver ? 'bg-primary-light ring-2 ring-primary/50' : 'bg-muted-light/60'}`}
    >
      <h3 className={`flex items-center px-3 py-1.5 text-[11px] font-bold tracking-wide uppercase ${STATUS_HEADERS[status]}`}>
        {STATUS_LABELS[status]}
        <span className="ml-auto rounded-full bg-white/25 px-2 text-[11px]">{tasks.length}</span>
      </h3>
      <div className="min-h-14 space-y-2 p-2">
        {tasks.map((task) => (
          <MyTaskCard key={task.id} task={task} onMove={(newStatus) => onMove(task.id, newStatus)} />
        ))}
        {tasks.length === 0 && <p className="py-3 text-center text-xs text-black/40">No tasks</p>}
      </div>
    </div>
  )
}
