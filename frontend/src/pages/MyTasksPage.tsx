import { useCallback } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import ErrorMessage from '../components/ErrorMessage'
import ProjectStatusColumn from '../components/ProjectStatusColumn'
import { STATUS_HEADERS } from '../components/status'
import TaskRow from '../components/TaskRow'
import { useApiQuery } from '../hooks/useApiQuery'
import { useTaskStatusChange } from '../hooks/useTaskStatusChange'
import { api } from '../services/api.service'
import { STATUS_LABELS, TASK_STATUSES, type AssignedTask, type TaskStatus } from '../types/models'

type Grouping = 'project' | 'status'

const GROUPINGS: { value: Grouping; label: string }[] = [
  { value: 'project', label: 'Project' },
  { value: 'status', label: 'Status' },
]

// Najbliži rok prvi, zadaci bez roka na kraju; ISO datumi se mogu porediti kao stringovi
function byDueDate(a: AssignedTask, b: AssignedTask) {
  if (a.dueDate === b.dueDate) return a.id - b.id
  if (a.dueDate === null) return 1
  if (b.dueDate === null) return -1
  return a.dueDate < b.dueDate ? -1 : 1
}

// Zadaci su već sortirani po roku, pa je redosled projekata „po najbližem roku“
function groupByProject(tasks: AssignedTask[]) {
  const groups = new Map<number, { project: AssignedTask['project']; tasks: AssignedTask[] }>()
  for (const task of tasks) {
    const group = groups.get(task.project.id)
    if (group) group.tasks.push(task)
    else groups.set(task.project.id, { project: task.project, tasks: [task] })
  }
  return [...groups.values()]
}

export default function MyTasksPage() {
  const { user } = useAuth()
  const userId = user!.id
  const [searchParams, setSearchParams] = useSearchParams()
  const grouping: Grouping = searchParams.get('group') === 'status' ? 'status' : 'project'

  const loadTasks = useCallback(() => api.getUserTasks(userId), [userId])
  const result = useApiQuery(loadTasks)
  const { tasks, moveTask, moveError } = useTaskStatusChange(result.data)

  const sorted = [...tasks].sort(byDueDate)

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
        <div aria-hidden className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 left-1/3 h-56 w-56 rounded-full bg-sand/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-3">
            <div className="space-y-1">
              <h1 className="text-3xl font-bold">My tasks</h1>
              <p className="text-sm text-sand">Tasks assigned to you across all projects</p>
            </div>
            {result.data && (
              <div className="flex flex-wrap gap-2">
                {TASK_STATUSES.map((status) => (
                  <span key={status} className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_HEADERS[status]}`}>
                    {STATUS_LABELS[status]}: {tasks.filter((t) => t.status === status).length}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold text-white/80">Group by</span>
            <div className="flex rounded-lg bg-white/10 p-1 font-semibold">
              {GROUPINGS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={grouping === value}
                  onClick={() => setSearchParams(value === 'project' ? {} : { group: value })}
                  className={`rounded-md px-3 py-1 outline-none focus-visible:ring-2 focus-visible:ring-sand ${
                    grouping === value ? 'bg-primary text-white' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ErrorMessage message={moveError} />

      {result.error ? (
        <div className="space-y-3">
          <ErrorMessage message={result.error} />
          <button type="button" onClick={result.reload} className="text-sm font-semibold text-primary-dark hover:underline">
            Try again
          </button>
        </div>
      ) : !result.data ? (
        <p className="text-black/60">Loading…</p>
      ) : tasks.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-muted bg-white/60 py-12 text-center text-black/60">
          No tasks assigned to you.
        </p>
      ) : grouping === 'project' ? (
        <div className={`space-y-5 transition-opacity ${result.loading ? 'opacity-60' : ''}`}>
          {groupByProject(sorted).map(({ project, tasks: projectTasks }) => {
            const done = projectTasks.filter((t) => t.status === 'DONE').length
            return (
              <section key={project.id} className="overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-muted/40">
                <div aria-hidden className="h-1 bg-linear-to-r from-primary via-sand to-charcoal-light" />
                <div className="flex items-center gap-3 px-4 py-3">
                  <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-light text-primary-dark">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
                      <path strokeLinejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h2 className="flex items-baseline gap-2">
                      <Link to={`/projects/${project.id}`} className="truncate font-bold hover:text-primary-dark">
                        {project.name}
                      </Link>
                      <span className="ml-auto shrink-0 text-xs text-black/50">
                        {done} of {projectTasks.length} done
                      </span>
                    </h2>
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted-light">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(done / projectTasks.length) * 100}%` }} />
                    </div>
                  </div>
                </div>
                {/* Mala tabla projekta: kolone se prikazuju i kad su prazne, da raspored bude isti */}
                <div className="grid gap-3 px-4 pb-4 md:grid-cols-3">
                  {TASK_STATUSES.map((status) => (
                    <ProjectStatusColumn
                      key={status}
                      status={status}
                      tasks={projectTasks.filter((t) => t.status === status)}
                      projectTaskIds={projectTasks.map((t) => t.id)}
                      onMove={moveTask}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <div className={`space-y-4 transition-opacity ${result.loading ? 'opacity-60' : ''}`}>
          {TASK_STATUSES.map((status) => {
            const group = sorted.filter((t) => t.status === status)
            return (
              // Ugrađeni <details> se sam otvara/zatvara
              <details key={status} open className="group overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-muted/40">
                <summary
                  className={`flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-bold tracking-wide uppercase ${STATUS_HEADERS[status]}`}
                >
                  <span aria-hidden className="transition-transform group-open:rotate-90">
                    ▸
                  </span>
                  {STATUS_LABELS[status]}
                  <span className="ml-auto rounded-full bg-white/25 px-2.5 py-0.5 text-xs">{group.length}</span>
                </summary>
                {group.length === 0 ? (
                  <p className="py-6 text-center text-sm text-black/50">No tasks</p>
                ) : (
                  <ul className="divide-y divide-muted/30">
                    {group.map((task) => (
                      <TaskRow key={task.id} task={task} onMove={(newStatus: TaskStatus) => moveTask(task.id, newStatus)} />
                    ))}
                  </ul>
                )}
              </details>
            )
          })}
        </div>
      )}
    </div>
  )
}
