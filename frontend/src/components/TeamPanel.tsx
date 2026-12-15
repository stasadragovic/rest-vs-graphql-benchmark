import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useApiQuery } from '../hooks/useApiQuery'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import { PROJECT_ROLES, ROLE_LABELS, type ProjectMember, type ProjectRole } from '../types/models'
import Avatar from './Avatar'
import ConfirmDialog from './ConfirmDialog'
import ErrorMessage from './ErrorMessage'
import { compareByName, joinedFormat } from './member'

const SELECT_CLASS =
  'rounded-md border border-muted bg-white px-2 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30'

const loadUsers = () => api.getUsers()

interface TeamPanelProps {
  projectId: number
  ownerId: number
  canManage: boolean
  onClose: () => void
}

// Članovi se učitavaju tek kad se panel otvori, pa otvaranje table nema dodatnih zahteva
export default function TeamPanel({ projectId, ownerId, canManage, onClose }: TeamPanelProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const loadMembers = useCallback(() => api.getProjectMembers(projectId), [projectId])
  const members = useApiQuery(loadMembers)
  const [removing, setRemoving] = useState<ProjectMember | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  const isOwner = (member: ProjectMember) => member.user.id === ownerId
  const sorted = [...(members.data ?? [])].sort(
    (a, b) => Number(isOwner(b)) - Number(isOwner(a)) || compareByName(a.user, b.user),
  )

  async function changeRole(member: ProjectMember, role: ProjectRole) {
    setError(null)
    try {
      await api.setProjectMember(projectId, member.user.id, role)
      members.reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <>
      {/* Klik na zatamnjenu pozadinu pogađa sam <dialog>, a ne njegov sadržaj */}
      <dialog
        ref={ref}
        onClose={onClose}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close()
        }}
        className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-sm bg-muted-light p-0 shadow-2xl transition-transform duration-200 backdrop:bg-charcoal/40 starting:translate-x-full"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between bg-charcoal px-5 py-4 text-white">
            <h2 className="text-lg font-semibold">
              Team
              {members.data && <span className="ml-2 text-sm font-normal text-sand">{members.data.length} members</span>}
            </h2>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Close"
              className="rounded-md px-2 py-1 text-xl leading-none text-muted hover:bg-white/10 hover:text-white"
            >
              ×
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {canManage && members.data && (
              <AddMemberForm projectId={projectId} members={members.data} onAdded={members.reload} />
            )}
            <ErrorMessage message={members.error ?? error} />
            {!members.data && !members.error && <p className="text-sm text-black/60">Loading…</p>}

            <ul className={`space-y-2 transition-opacity ${members.loading ? 'opacity-60' : ''}`}>
              {sorted.map((member) => (
                <li key={member.user.id} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-muted/40">
                  <Avatar name={member.user.name} color={isOwner(member) ? 'bg-primary' : 'bg-charcoal'} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">
                      {member.user.name}
                      {isOwner(member) && <span className="ml-1.5 text-xs font-normal text-black/50">· Owner</span>}
                    </span>
                    <span className="text-xs text-black/50">Joined {joinedFormat.format(new Date(member.joinedAt))}</span>
                  </span>
                  {canManage && !isOwner(member) ? (
                    <>
                      <select
                        value={member.role}
                        onChange={(e) => changeRole(member, e.target.value as ProjectRole)}
                        aria-label={`Role of ${member.user.name}`}
                        className={SELECT_CLASS}
                      >
                        {PROJECT_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setRemoving(member)}
                        aria-label={`Remove ${member.user.name}`}
                        className="rounded-md px-2 py-1 text-black/50 hover:bg-primary-light hover:text-primary-dark"
                      >
                        ×
                      </button>
                    </>
                  ) : (
                    <RoleBadge role={member.role} />
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </dialog>

      {/* Van panela, da njegovo zatvaranje ne bi zatvorilo i panel */}
      {removing && (
        <ConfirmDialog
          title="Remove member"
          message={`Remove ${removing.user.name} from this project?`}
          confirmLabel="Remove"
          onConfirm={async () => {
            await api.removeProjectMember(projectId, removing.user.id)
            setRemoving(null)
            members.reload()
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  )
}

function RoleBadge({ role }: { role: ProjectRole }) {
  return (
    <span
      className={`rounded-md px-2 py-0.5 text-xs font-bold ${
        role === 'MANAGER' ? 'bg-primary-light text-primary-dark' : 'bg-muted-light text-charcoal'
      }`}
    >
      {ROLE_LABELS[role]}
    </span>
  )
}

interface AddMemberFormProps {
  projectId: number
  members: ProjectMember[]
  onAdded: () => void
}

function AddMemberForm({ projectId, members, onAdded }: AddMemberFormProps) {
  const users = useApiQuery(loadUsers)
  const [userId, setUserId] = useState('')
  const [role, setRole] = useState<ProjectRole>('DEVELOPER')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const candidates = (users.data ?? []).filter((u) => !members.some((m) => m.user.id === u.id)).sort(compareByName)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await api.setProjectMember(projectId, Number(userId), role)
      setUserId('')
      onAdded()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-muted/40">
      <p className="text-xs font-semibold tracking-wide text-black/60 uppercase">Add member</p>
      <div className="flex gap-2">
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          required
          disabled={!users.data}
          aria-label="User"
          className={`${SELECT_CLASS} min-w-0 flex-1`}
        >
          <option value="">{users.data ? 'Choose user…' : 'Loading…'}</option>
          {candidates.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as ProjectRole)}
          aria-label="Role"
          className={SELECT_CLASS}
        >
          {PROJECT_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-primary-dark px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary disabled:opacity-60"
        >
          Add
        </button>
      </div>
      <ErrorMessage message={users.error ?? error} />
    </form>
  )
}
