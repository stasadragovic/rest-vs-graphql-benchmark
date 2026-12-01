import { useState, type FormEvent } from 'react'
import { errorMessage } from '../services/api-error'
import type { Project, ProjectInput } from '../types/models'
import ErrorMessage from './ErrorMessage'
import FormField from './FormField'
import Modal from './Modal'

interface ProjectFormDialogProps {
  project: Project | null
  onSave: (input: ProjectInput) => Promise<void>
  onClose: () => void
}

export default function ProjectFormDialog({ project, onSave, onClose }: ProjectFormDialogProps) {
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await onSave({ name: name.trim(), description: description.trim() || null })
    } catch (e) {
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  return (
    <Modal title={project ? 'Edit project' : 'New project'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Name" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Description</span>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-muted px-3 py-2 outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
          />
        </label>
        <ErrorMessage message={error} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-semibold hover:bg-muted-light">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
          >
            {saving ? 'Saving…' : project ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
