import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import Avatar from '../components/Avatar'
import ProfileLink from '../components/ProfileLink'
import CommentItem from '../components/CommentItem'
import ConfirmDialog from '../components/ConfirmDialog'
import ErrorMessage from '../components/ErrorMessage'
import PriorityBadge from '../components/PriorityBadge'
import TaskFormDialog from '../components/TaskFormDialog'
import { useApiQuery } from '../hooks/useApiQuery'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import { STATUS_LABELS, TASK_STATUSES, type Comment, type TaskStatus } from '../types/models'
import ErrorPage from './ErrorPage'

// dueDate je samo datum ("2026-03-14"), pa se formatira u UTC da ne bi pomerio dan
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

export default function TaskPage() {
  const taskId = Number(useParams().taskId)
  if (!Number.isInteger(taskId) || taskId <= 0) return <ErrorPage />
  return <TaskView taskId={taskId} />
}

function TaskView({ taskId }: { taskId: number }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const loadTask = useCallback(() => api.getTask(taskId), [taskId])
  const task = useApiQuery(loadTask)

  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deletingComment, setDeletingComment] = useState<Comment | null>(null)
  const [statusSaving, setStatusSaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [newComment, setNewComment] = useState('')
  const [commentSaving, setCommentSaving] = useState(false)

  async function changeStatus(status: TaskStatus) {
    setActionError(null)
    setStatusSaving(true)
    try {
      await api.updateTaskStatus(taskId, status)
      task.reload()
    } catch (e) {
      setActionError(`Couldn't change the status: ${errorMessage(e)}`)
    } finally {
      setStatusSaving(false)
    }
  }

  async function addComment(event: FormEvent) {
    event.preventDefault()
    setActionError(null)
    setCommentSaving(true)
    try {
      await api.createComment(taskId, newComment.trim())
      setNewComment('')
      task.reload()
    } catch (e) {
      setActionError(`Couldn't add the comment: ${errorMessage(e)}`)
    } finally {
      setCommentSaving(false)
    }
  }

  async function updateComment(commentId: number, text: string) {
    await api.updateComment(commentId, text)
    task.reload()
  }

  async function deleteComment() {
    if (!deletingComment) return
    await api.deleteComment(deletingComment.id)
    setDeletingComment(null)
    task.reload()
  }

  if (task.error) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="text-sm font-semibold text-primary-dark hover:underline">
          ← Projects
        </Link>
        <ErrorMessage message={task.error} />
        <button type="button" onClick={task.reload} className="text-sm font-semibold text-primary-dark hover:underline">
          Try again
        </button>
      </div>
    )
  }

  if (!task.data) {
    return <p className="text-black/60">Loading…</p>
  }

  const details = task.data

  async function deleteTask() {
    await api.deleteTask(taskId)
    navigate(`/projects/${details.project.id}`)
  }

  return (
    <div className={`space-y-6 transition-opacity ${task.loading ? 'opacity-60' : ''}`}>
      <Link to={`/projects/${details.project.id}`} className="text-sm font-semibold text-primary-dark hover:underline">
        ← {details.project.name}
      </Link>

      <div className="relative overflow-hidden rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
        <div aria-hidden className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-3">
            <h1 className="text-3xl font-bold">{details.title}</h1>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <PriorityBadge priority={details.priority} />
              <label className="flex items-center gap-2">
                <span className="font-semibold text-white/80">Status</span>
                <select
                  value={details.status}
                  onChange={(e) => changeStatus(e.target.value as TaskStatus)}
                  disabled={statusSaving}
                  className="rounded-md border-0 bg-white px-3 py-1.5 font-medium text-black outline-none focus:ring-2 focus:ring-sand disabled:opacity-60"
                >
                  {TASK_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-md bg-white px-4 py-2 text-sm font-bold text-charcoal shadow hover:bg-sand"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setDeleting(true)}
              className="rounded-md bg-primary px-4 py-2 text-sm font-bold text-white shadow hover:bg-primary-dark"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      <ErrorMessage message={actionError} />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6">
          <section className="space-y-2 rounded-xl bg-white p-5 shadow-md ring-1 ring-muted/40">
            <h2 className="text-sm font-bold tracking-wide text-charcoal-light uppercase">Description</h2>
            {details.description ? (
              <p className="text-sm whitespace-pre-line text-black/80">{details.description}</p>
            ) : (
              <p className="text-sm text-black/50 italic">No description</p>
            )}
          </section>

          <section className="space-y-4 rounded-xl bg-white p-5 shadow-md ring-1 ring-muted/40">
            <h2 className="text-sm font-bold tracking-wide text-charcoal-light uppercase">
              Comments <span className="text-black/40">({details.comments.length})</span>
            </h2>
            {details.comments.length === 0 ? (
              <p className="text-sm text-black/50">No comments yet.</p>
            ) : (
              <ul className="space-y-4">
                {details.comments.map((comment) => (
                  <CommentItem
                    key={comment.id}
                    comment={comment}
                    isAuthor={comment.author.id === user?.id}
                    onUpdate={(text) => updateComment(comment.id, text)}
                    onDelete={() => setDeletingComment(comment)}
                  />
                ))}
              </ul>
            )}
            <form onSubmit={addComment} className="space-y-2 border-t border-muted/30 pt-4">
              <textarea
                rows={3}
                required
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a comment…"
                aria-label="New comment"
                className="w-full rounded-md border border-muted px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={commentSaving || !newComment.trim()}
                  className="rounded-md bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
                >
                  {commentSaving ? 'Adding…' : 'Add comment'}
                </button>
              </div>
            </form>
          </section>
        </div>

        <aside className="overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-muted/40">
          <div aria-hidden className="h-1.5 bg-linear-to-r from-primary via-sand to-charcoal-light" />
          <dl className="space-y-4 p-5 text-sm">
            <Detail label="Assignee">
              {details.assignee ? (
                <span className="flex items-center gap-2">
                  <Avatar name={details.assignee.name} />
                  <ProfileLink user={details.assignee} />
                </span>
              ) : (
                <span className="text-black/50 italic">Unassigned</span>
              )}
            </Detail>
            <Detail label="Due date">
              {details.dueDate ? dateFormat.format(new Date(details.dueDate)) : <span className="text-black/50 italic">None</span>}
            </Detail>
            <Detail label="Project">
              <Link to={`/projects/${details.project.id}`} className="text-primary-dark hover:underline">
                {details.project.name}
              </Link>
            </Detail>
            <Detail label="Created">{dateTimeFormat.format(new Date(details.createdAt))}</Detail>
            <Detail label="Updated">{dateTimeFormat.format(new Date(details.updatedAt))}</Detail>
          </dl>
        </aside>
      </div>

      {editing && (
        <TaskFormDialog
          projectId={details.project.id}
          task={details}
          onSave={async (input, status) => {
            await api.updateTask(taskId, { ...input, status })
            setEditing(false)
            task.reload()
          }}
          onClose={() => setEditing(false)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete task"
          message={`Delete "${details.title}"? Its comments will be deleted too.`}
          confirmLabel="Delete"
          onConfirm={deleteTask}
          onClose={() => setDeleting(false)}
        />
      )}
      {deletingComment && (
        <ConfirmDialog
          title="Delete comment"
          message="Delete this comment?"
          confirmLabel="Delete"
          onConfirm={deleteComment}
          onClose={() => setDeletingComment(null)}
        />
      )}
    </div>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className="text-xs font-bold tracking-wide text-charcoal-light uppercase">{label}</dt>
      <dd className="font-medium text-black">{children}</dd>
    </div>
  )
}
