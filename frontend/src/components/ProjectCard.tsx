import { Link } from 'react-router'
import type { Project } from '../types/models'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' })

interface ProjectCardProps {
  project: Project
  canManage: boolean
  onEdit: () => void
  onDelete: () => void
}

export default function ProjectCard({ project, canManage, onEdit, onDelete }: ProjectCardProps) {
  return (
    <article className="relative flex flex-col gap-3 rounded-xl border border-muted/40 bg-white p-5 shadow-sm transition hover:border-primary hover:shadow-md">
      <h2 className="font-semibold">
        {/* after:inset-0 rasteže link preko cele kartice, a dugmad ostaju klikabilna iznad njega */}
        <Link to={`/projects/${project.id}`} className="after:absolute after:inset-0 hover:text-primary-dark">
          {project.name}
        </Link>
      </h2>
      <p className="line-clamp-2 text-sm text-black/70">
        {project.description ?? <span className="italic">No description</span>}
      </p>
      <div className="mt-auto flex items-center justify-between gap-2 border-t border-muted/30 pt-3 text-xs text-black/60">
        <span>
          {project.owner.name} · {dateFormat.format(new Date(project.createdAt))}
        </span>
        {canManage && (
          <span className="relative flex gap-1">
            <button type="button" onClick={onEdit} className="rounded px-2 py-1 font-semibold hover:bg-muted-light">
              Edit
            </button>
            <button
              type="button"
              onClick={onDelete}
              className="rounded px-2 py-1 font-semibold text-primary-dark hover:bg-primary-light"
            >
              Delete
            </button>
          </span>
        )}
      </div>
    </article>
  )
}
