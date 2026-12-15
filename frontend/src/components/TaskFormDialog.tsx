import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { useApiQuery } from '../hooks/useApiQuery'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import { STATUS_LABELS, TASK_STATUSES, type NewTaskInput, type TaskDetails, type TaskStatus } from '../types/models'
import ErrorMessage from './ErrorMessage'
import FormField from './FormField'
import { compareByName } from './member'
import Modal from './Modal'
import { PRIORITIES } from './priority'

const FIELD_CLASS =
  'w-full rounded-md border border-muted bg-white px-3 py-2 outline-none focus:border-primary focus:ring-2 focus:ring-primary/30'

interface TaskFormDialogProps {
  projectId: number
  // null = novi zadatak (bez polja za status)
  task: TaskDetails | null
  onSave: (input: NewTaskInput, status: TaskStatus) => Promise<void>
  onClose: () => void
}

export default function TaskFormDialog({ projectId, task, onSave, onClose }: TaskFormDialogProps) {
  // Zaduženi može biti samo član projekta (pravilo backenda), pa se nude samo članovi
  const loadMembers = useCallback(() => api.getProjectMembers(projectId), [projectId])
  const members = useApiQuery(loadMembers)
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'TODO')
  const [priority, setPriority] = useState(task?.priority ?? 2)
  const [assigneeId, setAssigneeId] = useState(task?.assignee ? String(task.assignee.id) : '')
  const [dueDate, setDueDate] = useState(task?.dueDate ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Dok se lista članova ne učita, trenutni izvršilac mora biti u listi da se ne bi izgubio
  const assigneeOptions = members.data?.map((m) => m.user).sort(compareByName) ?? (task?.assignee ? [task.assignee] : [])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await onSave(
        {
          title: title.trim(),
          description: description.trim() || null,
          priority,
          assigneeId: assigneeId ? Number(assigneeId) : null,
          dueDate: dueDate || null,
        },
        status,
      )
    } catch (e) {
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  return (
    <Modal title={task ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Title" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        <Field label="Description">
          <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className={FIELD_CLASS} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {task && (
            <Field label="Status">
              <select value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)} className={FIELD_CLASS}>
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Priority">
            <select value={priority} onChange={(e) => setPriority(Number(e.target.value))} className={FIELD_CLASS}>
              {Object.entries(PRIORITIES).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assignee">
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              disabled={!members.data}
              className={FIELD_CLASS}
            >
              <option value="">Unassigned</option>
              {assigneeOptions.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Due date">
            <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={FIELD_CLASS} />
          </Field>
        </div>
        <ErrorMessage message={members.error ?? error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-semibold hover:bg-muted-light">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
          >
            {saving ? 'Saving…' : task ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  )
}
