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
  const emptyMessage =
    ownerId === null
      ? 'No projects yet.'
      : ownerId === user?.id
        ? "You don't own any projects yet."
        : `${ownerName} doesn't own any projects.`

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Projects</h1>
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="rounded-md bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary"
        >
          + New project
        </button>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <span className="font-medium">Owner</span>
        <select
          value={ownerParam ?? ''}
          onChange={(e) => selectOwner(e.target.value)}
          className="rounded-md border border-muted bg-white px-3 py-1.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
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
        <p className="text-black/60">{emptyMessage}</p>
      ) : (
        <div className={projects.loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                className="rounded-md border border-muted bg-white px-4 py-2 text-sm font-semibold hover:border-primary disabled:opacity-60"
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
