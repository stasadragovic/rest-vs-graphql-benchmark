import { useState, type DragEvent } from 'react'
import { STATUS_LABELS, type TaskStatus, type TaskSummary } from '../types/models'
import TaskCard from './TaskCard'

const HEADERS: Record<TaskStatus, string> = {
  TODO: 'bg-charcoal-light text-white',
  IN_PROGRESS: 'bg-sand text-charcoal',
  DONE: 'bg-primary-dark text-white',
}

interface BoardColumnProps {
  status: TaskStatus
  tasks: TaskSummary[]
  onMove: (taskId: number, status: TaskStatus) => void
}

export default function BoardColumn({ status, tasks, onMove }: BoardColumnProps) {
  const [dragOver, setDragOver] = useState(false)

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    setDragOver(false)
    const taskId = Number(e.dataTransfer.getData('text/plain'))
    if (taskId) onMove(taskId, status)
  }

  return (
    <section
      // preventDefault u dragOver je znak browser-u da se ovde sme spustiti
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={() => setDragOver(true)}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
      }}
      onDrop={handleDrop}
      className={`overflow-hidden rounded-xl bg-white shadow-md transition ${
        dragOver ? 'ring-4 ring-primary/50' : 'ring-1 ring-muted/40'
      }`}
    >
      <h2 className={`flex items-center gap-2 px-4 py-3 text-sm font-bold tracking-wide uppercase ${HEADERS[status]}`}>
        {STATUS_LABELS[status]}
        <span className="ml-auto rounded-full bg-white/25 px-2.5 py-0.5 text-xs">{tasks.length}</span>
      </h2>
      <div className={`flex min-h-24 flex-col gap-3 p-3 transition-colors ${dragOver ? 'bg-primary-light' : 'bg-muted-light/60'}`}>
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} onMove={(newStatus) => onMove(task.id, newStatus)} />
        ))}
        {tasks.length === 0 && <p className="py-6 text-center text-sm text-black/50">No tasks</p>}
      </div>
    </section>
  )
}
