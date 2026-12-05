import { useCallback, useState } from 'react'
import { Link, useParams } from 'react-router'
import Avatar from '../components/Avatar'
import BoardColumn from '../components/BoardColumn'
import ErrorMessage from '../components/ErrorMessage'
import TaskFormDialog from '../components/TaskFormDialog'
import { useApiQuery } from '../hooks/useApiQuery'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import { TASK_STATUSES, type TaskStatus } from '../types/models'
import ErrorPage from './ErrorPage'

export default function BoardPage() {
  const projectId = Number(useParams().projectId)
  if (!Number.isInteger(projectId) || projectId <= 0) return <ErrorPage />
  return <Board projectId={projectId} />
}

function Board({ projectId }: { projectId: number }) {
  const loadBoard = useCallback(() => api.getProjectBoard(projectId), [projectId])
  const board = useApiQuery(loadBoard)
  // Status koji je korisnik izabrao, pre nego što backend potvrdi (kartica se pomera odmah)
  const [moved, setMoved] = useState<Record<number, TaskStatus>>({})
  const [moveError, setMoveError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const tasks = board.data?.tasks.map((task) => (moved[task.id] ? { ...task, status: moved[task.id] } : task)) ?? []

  async function moveTask(taskId: number, status: TaskStatus) {
    const task = tasks.find((t) => t.id === taskId)
    if (!task || task.status === status) return

    setMoveError(null)
    setMoved((m) => ({ ...m, [taskId]: status }))
    try {
      await api.updateTaskStatus(taskId, status)
    } catch (e) {
      // Vraća karticu samo ako je u međuvremenu nije pomerio na drugo mesto
      setMoved((m) => (m[taskId] === status ? { ...m, [taskId]: task.status } : m))
      setMoveError(`Couldn't move "${task.title}": ${errorMessage(e)}`)
    }
  }

  const backLink = (
    <Link to="/projects" className="text-sm font-semibold text-primary-dark hover:underline">
      ← Projects
    </Link>
  )

  if (board.error) {
    return (
      <div className="space-y-4">
        {backLink}
        <ErrorMessage message={board.error} />
        <button type="button" onClick={board.reload} className="text-sm font-semibold text-primary-dark hover:underline">
          Try again
        </button>
      </div>
    )
  }

  if (!board.data) {
    return <p className="text-black/60">Loading…</p>
  }

  const { project } = board.data

  return (
    <div className={`space-y-6 transition-opacity ${board.loading ? 'opacity-60' : ''}`}>
      {backLink}
      <div className="relative overflow-hidden rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
        <div aria-hidden className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold">{project.name}</h1>
            {project.description && <p className="max-w-3xl text-sm text-white/75">{project.description}</p>}
            <p className="flex items-center gap-2 text-sm text-sand">
              <Avatar name={project.owner.name} color="bg-primary" />
              Owner: <span className="font-semibold text-white">{project.owner.name}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-bold text-white shadow hover:bg-primary-dark"
          >
            + New task
          </button>
        </div>
      </div>

      <ErrorMessage message={moveError} />

      <div className="grid items-start gap-4 md:grid-cols-3">
        {TASK_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            tasks={tasks.filter((task) => task.status === status)}
            onMove={moveTask}
          />
        ))}
      </div>

      {creating && (
        <TaskFormDialog
          task={null}
          onSave={async (input) => {
            await api.createTask(projectId, input)
            setCreating(false)
            board.reload()
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}
