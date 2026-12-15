import { Link } from 'react-router'
import type { Project } from '../types/models'
import Avatar from './Avatar'
import ProfileLink from './ProfileLink'

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' })

interface ProjectCardProps {
  project: Project
  canManage: boolean
  onEdit: () => void
  onDelete: () => void
}

export default function ProjectCard({ project, canManage, onEdit, onDelete }: ProjectCardProps) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-muted/40 transition hover:-translate-y-0.5 hover:shadow-xl hover:ring-primary">
      <div aria-hidden className="h-1.5 bg-linear-to-r from-primary via-sand to-charcoal-light" />
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-bold">
            {/* after:inset-0 rasteže link preko cele kartice, a dugmad ostaju klikabilna iznad njega */}
            <Link to={`/projects/${project.id}`} className="after:absolute after:inset-0 hover:text-primary-dark">
              {project.name}
            </Link>
          </h2>
          {canManage && (
            <span className="shrink-0 rounded-md bg-sand px-2 py-0.5 text-xs font-bold tracking-wide text-charcoal uppercase">
              Yours
            </span>
          )}
        </div>
        <p className="line-clamp-2 text-sm text-black/70">
          {project.description ?? <span className="italic">No description</span>}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-muted/30 pt-3 text-xs">
          <span className="flex min-w-0 items-center gap-2 text-black/70">
            <Avatar name={project.owner.name} color="bg-primary" />
            <span className="min-w-0">
              {/* relative: link vlasnika je iznad linka koji pokriva celu karticu */}
              <ProfileLink user={project.owner} className="relative block truncate font-semibold text-black" />
              {dateFormat.format(new Date(project.createdAt))}
            </span>
          </span>
          {canManage && (
            <span className="relative flex gap-1">
              <button
                type="button"
                onClick={onEdit}
                className="rounded-md px-2.5 py-1 font-semibold ring-1 ring-muted hover:bg-muted-light"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="rounded-md bg-primary-light px-2.5 py-1 font-semibold text-primary-dark hover:bg-primary hover:text-white"
              >
                Delete
              </button>
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
