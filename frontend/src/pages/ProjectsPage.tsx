import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import ConfirmDialog from '../components/ConfirmDialog'
import ErrorMessage from '../components/ErrorMessage'
import ProjectCard from '../components/ProjectCard'
import ProjectFormDialog from '../components/ProjectFormDialog'
import { useApiQuery } from '../hooks/useApiQuery'
import { api } from '../services/api.service'
import type { Project, ProjectInput } from '../types/models'

const PAGE_SIZE = 20

const loadUsers = () => api.getUsers()

export default function ProjectsPage() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [editing, setEditing] = useState<Project | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)

  // ?owner=me → prijavljeni korisnik, ?owner=7 → korisnik 7, bez parametra → svi projekti
  const ownerParam = searchParams.get('owner')
  const ownerId = ownerParam === 'me' ? (user?.id ?? null) : Number(ownerParam) || null

  const loadProjects = useCallback(
    () => (ownerId === null ? api.getProjects(limit) : api.getUserProjects(ownerId)),
    [ownerId, limit],
  )
  const projects = useApiQuery(loadProjects)
  const users = useApiQuery(loadUsers)

  const hasMore = ownerId === null && projects.data?.length === limit

  function selectOwner(value: string) {
    setLimit(PAGE_SIZE)
    setSearchParams(value ? { owner: value } : {})
  }

  async function saveProject(input: ProjectInput) {
    if (editing === 'new') {
      await api.createProject(input)
      // Lista „All“ je sortirana po id-ju, pa se novi projekat vidi tek u „My projects“
      selectOwner('me')
    } else if (editing) {
      await api.updateProject(editing.id, input)
    }
    setEditing(null)
    projects.reload()
  }

  async function deleteProject() {
    if (!deleting) return
    await api.deleteProject(deleting.id)
    setDeleting(null)
    projects.reload()
  }

  const ownerName = users.data?.find((u) => u.id === ownerId)?.name ?? 'This user'
  const heading =
    ownerId === null ? 'All projects' : ownerId === user?.id ? 'My projects' : `Projects owned by ${ownerName}`
  const emptyMessage =
    ownerId === null
      ? 'No projects yet.'
      : ownerId === user?.id
        ? "You don't own any projects yet."
        : `${ownerName} doesn't own any projects.`

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
        <div aria-hidden className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 left-1/3 h-56 w-56 rounded-full bg-sand/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-3xl font-bold">Projects</h1>
            <p className="text-sm text-sand">{heading}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-white/80">Owner</span>
              <select
                value={ownerParam ?? ''}
                onChange={(e) => selectOwner(e.target.value)}
                className="rounded-md border-0 bg-white px-3 py-2 font-medium text-black outline-none focus:ring-2 focus:ring-sand"
              >
                <option value="">All projects</option>
                <option value="me">My projects</option>
                {users.data && (
                  <optgroup label="Users">
                    {users.data
                      .filter((u) => u.id !== user?.id)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="rounded-md bg-primary px-4 py-2 text-sm font-bold text-white shadow hover:bg-primary-dark"
            >
              + New project
            </button>
          </div>
        </div>
      </div>

      {projects.error ? (
        <div className="space-y-3">
          <ErrorMessage message={projects.error} />
          <button type="button" onClick={projects.reload} className="text-sm font-semibold text-primary-dark hover:underline">
            Try again
          </button>
        </div>
      ) : !projects.data ? (
        <p className="text-black/60">Loading…</p>
      ) : projects.data.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed border-muted bg-white/60 py-12 text-center text-black/60">
          {emptyMessage}
        </p>
      ) : (
        <div className={projects.loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.data.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                canManage={project.owner.id === user?.id}
                onEdit={() => setEditing(project)}
                onDelete={() => setDeleting(project)}
              />
            ))}
          </div>
          {hasMore && (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={() => setLimit((n) => n + PAGE_SIZE)}
                disabled={projects.loading}
                className="rounded-md border-2 border-primary bg-white px-5 py-2 text-sm font-bold text-primary-dark shadow-sm hover:bg-primary hover:text-white disabled:opacity-60"
              >
                {projects.loading ? 'Loading…' : 'Show more'}
              </button>
            </div>
          )}
        </div>
      )}

      {editing && (
        <ProjectFormDialog
          project={editing === 'new' ? null : editing}
          onSave={saveProject}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete project"
          message={`Delete "${deleting.name}"? Its tasks and comments will be deleted too.`}
          confirmLabel="Delete"
          onConfirm={deleteProject}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
