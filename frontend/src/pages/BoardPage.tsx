import { useCallback, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { assigneeKeyOf, buildAssigneeOptions, type AssigneeKey } from '../components/assignee'
import AssigneeFilter, { AssigneeChips } from '../components/AssigneeFilter'
import Avatar from '../components/Avatar'
import BoardColumn from '../components/BoardColumn'
import ErrorMessage from '../components/ErrorMessage'
import { HERO_BUTTON_CLASS } from '../components/hero'
import ProfileLink from '../components/ProfileLink'
import TaskFormDialog from '../components/TaskFormDialog'
import TeamPanel from '../components/TeamPanel'
import TechnologiesDialog from '../components/TechnologiesDialog'
import { compareTechnologies } from '../components/technology'
import { useApiQuery } from '../hooks/useApiQuery'
import { useTaskStatusChange } from '../hooks/useTaskStatusChange'
import { api } from '../services/api.service'
import { TASK_STATUSES, TECHNOLOGY_TYPE_LABELS } from '../types/models'
import ErrorPage from './ErrorPage'

export default function BoardPage() {
  const projectId = Number(useParams().projectId)
  if (!Number.isInteger(projectId) || projectId <= 0) return <ErrorPage />
  return <Board projectId={projectId} />
}

// ?assignees=7,12,unassigned → [7, 12, 'unassigned']; neispravne vrednosti se preskaču
function parseAssignees(value: string | null): AssigneeKey[] {
  if (!value) return []
  return value
    .split(',')
    .map((part) => (part === 'unassigned' ? part : Number(part)))
    .filter((key) => key === 'unassigned' || (Number.isInteger(key) && key > 0))
}

function Board({ projectId }: { projectId: number }) {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const loadBoard = useCallback(() => api.getProjectBoard(projectId), [projectId])
  const board = useApiQuery(loadBoard)
  const { tasks, moveTask, moveError } = useTaskStatusChange(board.data?.tasks)
  const [creating, setCreating] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const [editingTechnologies, setEditingTechnologies] = useState(false)

  // replace: svaki klik u filteru ne pravi novi korak u istoriji browser-a
  function selectAssignees(keys: AssigneeKey[]) {
    setSearchParams(keys.length ? { assignees: keys.join(',') } : {}, { replace: true })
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
  const canManage = project.owner.id === user?.id
  const technologies = [...board.data.technologies].sort((a, b) => compareTechnologies(a.technology, b.technology))

  // Filter radi nad već učitanim zadacima – ne šalje nove zahteve ni u jednom API-ju
  const present = new Set(tasks.map(assigneeKeyOf))
  const selected = parseAssignees(searchParams.get('assignees')).filter((key) => present.has(key))
  const visibleTasks = selected.length ? tasks.filter((task) => selected.includes(assigneeKeyOf(task))) : tasks
  const assigneeOptions = buildAssigneeOptions(tasks, user?.id)
  const toggleAssignee = (key: AssigneeKey) =>
    selectAssignees(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key])

  return (
    <div className={`space-y-6 transition-opacity ${board.loading ? 'opacity-60' : ''}`}>
      {backLink}
      {/* Hero ne seče sadržaj (lista filtera izlazi van njega); seče se samo sloj sa krugom */}
      <div className="relative rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-2xl">
          <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
        </div>
        {/* Dve kolone: kad dugme postane šire (bedž sa brojem), sužava se tekst, a dugmad ostaju desno */}
        <div className="relative grid gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <div className="min-w-0 space-y-3">
            <h1 className="text-3xl font-bold">{project.name}</h1>
            {project.description && <p className="max-w-3xl text-sm text-white/75">{project.description}</p>}
            <p className="flex items-center gap-2 text-sm text-sand">
              <Avatar name={project.owner.name} color="bg-primary" />
              Owner: <ProfileLink user={project.owner} className="font-semibold text-white" />
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {technologies.map(({ technology, version }) => (
                <span
                  key={technology.id}
                  title={TECHNOLOGY_TYPE_LABELS[technology.type]}
                  className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold ring-1 ring-white/20"
                >
                  {technology.name} <span className="font-normal text-sand">{version}</span>
                </span>
              ))}
              {technologies.length === 0 && <span className="text-xs text-white/60">No technologies yet</span>}
              {canManage && (
                <button
                  type="button"
                  onClick={() => setEditingTechnologies(true)}
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-sand ring-1 ring-sand/50 hover:bg-white/10"
                >
                  {technologies.length === 0 ? '+ Add' : 'Edit'}
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 md:justify-end">
            <button type="button" onClick={() => setTeamOpen(true)} className={`${HERO_BUTTON_CLASS} bg-white/10`}>
              <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
                <circle cx="9" cy="8" r="3.5" />
                <path strokeLinecap="round" d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" />
              </svg>
              Team
            </button>
            <AssigneeFilter
              options={assigneeOptions}
              currentUserId={user?.id}
              selected={selected}
              onToggle={toggleAssignee}
            />
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-bold text-white shadow hover:bg-primary-dark"
            >
              + New task
            </button>
          </div>
        </div>
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AssigneeChips options={assigneeOptions} currentUserId={user?.id} selected={selected} onToggle={toggleAssignee} />
          <p className="text-sm text-black/60">
            Showing {visibleTasks.length} of {tasks.length} tasks ·{' '}
            <button type="button" onClick={() => selectAssignees([])} className="font-semibold text-primary-dark hover:underline">
              Clear
            </button>
          </p>
        </div>
      )}

      <ErrorMessage message={moveError} />

      <div className="grid items-start gap-4 md:grid-cols-3">
        {TASK_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            tasks={visibleTasks.filter((task) => task.status === status)}
            onMove={moveTask}
          />
        ))}
      </div>

      {creating && (
        <TaskFormDialog
          projectId={projectId}
          task={null}
          onSave={async (input) => {
            await api.createTask(projectId, input)
            setCreating(false)
            board.reload()
          }}
          onClose={() => setCreating(false)}
        />
      )}
      {teamOpen && (
        <TeamPanel
          projectId={projectId}
          ownerId={project.owner.id}
          canManage={canManage}
          onClose={() => setTeamOpen(false)}
        />
      )}
      {editingTechnologies && (
        <TechnologiesDialog
          projectId={projectId}
          technologies={board.data.technologies}
          onChanged={board.reload}
          onClose={() => setEditingTechnologies(false)}
        />
      )}
    </div>
  )
}
