import { useState, type FormEvent } from 'react'
import { useApiQuery } from '../hooks/useApiQuery'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import { TECHNOLOGY_TYPE_LABELS, TECHNOLOGY_TYPES, type ProjectTechnology } from '../types/models'
import ErrorMessage from './ErrorMessage'
import Modal from './Modal'
import { compareTechnologies } from './technology'

const INPUT_CLASS =
  'rounded-md border border-muted bg-white px-2.5 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30'

const loadCatalog = () => api.getTechnologies()

interface TechnologiesDialogProps {
  projectId: number
  technologies: ProjectTechnology[]
  // Posle svake izmene tabla se ponovo učitava, pa lista ovde dobija nove podatke
  onChanged: () => void
  onClose: () => void
}

export default function TechnologiesDialog({ projectId, technologies, onChanged, onClose }: TechnologiesDialogProps) {
  const catalog = useApiQuery(loadCatalog)
  const [drafts, setDrafts] = useState<Record<number, string>>({})
  const [newTechnologyId, setNewTechnologyId] = useState('')
  const [newVersion, setNewVersion] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const sorted = [...technologies].sort((a, b) => compareTechnologies(a.technology, b.technology))
  const available = (catalog.data ?? []).filter((t) => !technologies.some((pt) => pt.technology.id === t.id))

  async function run(action: () => Promise<void>): Promise<boolean> {
    setError(null)
    setBusy(true)
    try {
      await action()
      onChanged()
      return true
    } catch (e) {
      setError(errorMessage(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    const added = await run(() => api.setProjectTechnology(projectId, Number(newTechnologyId), newVersion.trim()))
    if (added) {
      setNewTechnologyId('')
      setNewVersion('')
    }
  }

  return (
    <Modal title="Technologies" onClose={onClose}>
      {sorted.length === 0 ? (
        <p className="text-sm text-black/60">This project has no technologies yet.</p>
      ) : (
        <ul className="divide-y divide-muted/30">
          {sorted.map(({ technology, version }) => {
            const draft = drafts[technology.id] ?? version
            const changed = draft.trim() !== version
            return (
              <li key={technology.id}>
                {/* Svaki red je forma, pa Enter u polju za verziju čuva izmenu */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (changed) run(() => api.setProjectTechnology(projectId, technology.id, draft.trim()))
                  }}
                  className="flex items-center gap-2 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{technology.name}</span>
                    <span className="text-xs text-black/50">{TECHNOLOGY_TYPE_LABELS[technology.type]}</span>
                  </span>
                  <input
                    value={draft}
                    onChange={(e) => setDrafts({ ...drafts, [technology.id]: e.target.value })}
                    required
                    maxLength={30}
                    aria-label={`${technology.name} version`}
                    className={`${INPUT_CLASS} w-24`}
                  />
                  {changed && (
                    <button
                      type="submit"
                      disabled={busy || !draft.trim()}
                      className="rounded-md bg-primary-dark px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-primary disabled:opacity-60"
                    >
                      Save
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => run(() => api.removeProjectTechnology(projectId, technology.id))}
                    disabled={busy}
                    aria-label={`Remove ${technology.name}`}
                    className="rounded-md px-2 py-1 text-black/50 hover:bg-primary-light hover:text-primary-dark disabled:opacity-60"
                  >
                    ×
                  </button>
                </form>
              </li>
            )
          })}
        </ul>
      )}

      <form onSubmit={add} className="space-y-2 rounded-xl bg-muted-light/60 p-3">
        <p className="text-xs font-semibold tracking-wide text-black/60 uppercase">Add technology</p>
        <div className="flex gap-2">
          <select
            value={newTechnologyId}
            onChange={(e) => setNewTechnologyId(e.target.value)}
            required
            disabled={!catalog.data}
            aria-label="Technology"
            className={`${INPUT_CLASS} min-w-0 flex-1`}
          >
            <option value="">{catalog.data ? 'Choose…' : 'Loading…'}</option>
            {TECHNOLOGY_TYPES.map((type) => {
              const options = available.filter((t) => t.type === type).sort(compareTechnologies)
              if (options.length === 0) return null
              return (
                <optgroup key={type} label={TECHNOLOGY_TYPE_LABELS[type]}>
                  {options.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
              )
            })}
          </select>
          <input
            value={newVersion}
            onChange={(e) => setNewVersion(e.target.value)}
            required
            maxLength={30}
            placeholder="Version"
            aria-label="Version"
            className={`${INPUT_CLASS} w-24`}
          />
          <button
            type="submit"
            disabled={busy || !newVersion.trim()}
            className="rounded-md bg-primary-dark px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
          >
            Add
          </button>
        </div>
      </form>

      <ErrorMessage message={catalog.error ?? error} />
      <div className="flex justify-end">
        <button type="button" onClick={onClose} className="rounded-md px-4 py-2 text-sm font-semibold hover:bg-muted-light">
          Done
        </button>
      </div>
    </Modal>
  )
}
