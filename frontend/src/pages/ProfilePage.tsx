import { useCallback } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import Avatar from '../components/Avatar'
import ErrorMessage from '../components/ErrorMessage'
import { joinedFormat } from '../components/member'
import RoleBadge from '../components/RoleBadge'
import { compareTechnologies } from '../components/technology'
import { useApiQuery } from '../hooks/useApiQuery'
import { api } from '../services/api.service'
import {
  PROJECT_ROLES,
  ROLE_LABELS,
  TECHNOLOGY_TYPE_LABELS,
  TECHNOLOGY_TYPES,
  type Membership,
  type Technology,
  type UserProfile,
} from '../types/models'
import ErrorPage from './ErrorPage'

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' })

export default function ProfilePage() {
  const userId = Number(useParams().userId)
  if (!Number.isInteger(userId) || userId <= 0) return <ErrorPage />
  return <Profile userId={userId} />
}

// Projekti koje korisnik vodi prvi, pa ostali po nazivu
function compareMemberships(a: Membership, b: Membership) {
  return (
    Number(b.role === 'MANAGER') - Number(a.role === 'MANAGER') ||
    a.project.name.localeCompare(b.project.name, undefined, { numeric: true })
  )
}

// Svaka tehnologija jednom, sa brojem projekata na kojima je korišćena
function countTechnologies(memberships: Membership[]) {
  const counts = new Map<number, { technology: Technology; count: number }>()
  for (const { project } of memberships) {
    for (const technology of project.technologies) {
      const entry = counts.get(technology.id)
      if (entry) entry.count++
      else counts.set(technology.id, { technology, count: 1 })
    }
  }
  return [...counts.values()].sort((a, b) => compareTechnologies(a.technology, b.technology))
}

function Profile({ userId }: { userId: number }) {
  const { user: currentUser } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const loadProfile = useCallback(() => api.getUserProfile(userId), [userId])
  const profile = useApiQuery(loadProfile)

  if (profile.error) {
    return (
      <div className="space-y-3">
        <ErrorMessage message={profile.error} />
        <button type="button" onClick={profile.reload} className="text-sm font-semibold text-primary-dark hover:underline">
          Try again
        </button>
      </div>
    )
  }

  if (!profile.data) {
    return <p className="text-black/60">Loading…</p>
  }

  const { user, memberships } = profile.data
  const technologies = countTechnologies(memberships)

  // Filteri su u URL-u (?technology=3&role=MANAGER) i rade nad već učitanim podacima
  const technologyId = Number(searchParams.get('technology'))
  const selectedTechnology = technologies.find((t) => t.technology.id === technologyId)?.technology ?? null
  const roleParam = searchParams.get('role')
  const selectedRole = PROJECT_ROLES.find((role) => role === roleParam) ?? null

  function setFilter(key: 'technology' | 'role', value: string | null) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  const visible = memberships
    .filter((m) => !selectedTechnology || m.project.technologies.some((t) => t.id === selectedTechnology.id))
    .filter((m) => !selectedRole || m.role === selectedRole)
    .sort(compareMemberships)

  return (
    <div className={`space-y-6 transition-opacity ${profile.loading ? 'opacity-60' : ''}`}>
      <ProfileHero profile={profile.data} isCurrentUser={user.id === currentUser?.id} technologyCount={technologies.length} />

      <section className="space-y-3 rounded-xl bg-white p-5 shadow-md ring-1 ring-muted/40">
        <h2 className="text-lg font-bold">Technologies</h2>
        {technologies.length === 0 ? (
          <p className="text-sm text-black/60">No technologies yet.</p>
        ) : (
          <dl className="space-y-2">
            {TECHNOLOGY_TYPES.map((type) => {
              const ofType = technologies.filter((t) => t.technology.type === type)
              if (ofType.length === 0) return null
              return (
                <div key={type} className="flex flex-wrap items-center gap-2">
                  <dt className="w-24 shrink-0 text-xs font-semibold tracking-wide text-black/50 uppercase">
                    {TECHNOLOGY_TYPE_LABELS[type]}
                  </dt>
                  {ofType.map(({ technology, count }) => {
                    const active = selectedTechnology?.id === technology.id
                    return (
                      <dd key={technology.id}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFilter('technology', active ? null : String(technology.id))}
                          className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 transition ${
                            active
                              ? 'bg-primary text-white ring-primary'
                              : 'bg-muted-light/60 text-charcoal ring-muted hover:bg-primary-light hover:ring-primary'
                          }`}
                        >
                          {technology.name}
                          <span className={`ml-1.5 font-normal ${active ? 'text-white/80' : 'text-black/50'}`}>{count}</span>
                        </button>
                      </dd>
                    )
                  })}
                </div>
              )
            })}
          </dl>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Projects</h2>
          <div className="flex flex-wrap rounded-lg bg-white p-1 text-sm font-semibold shadow-sm ring-1 ring-muted/40">
            {[null, ...PROJECT_ROLES].map((role) => (
              <button
                key={role ?? 'all'}
                type="button"
                aria-pressed={selectedRole === role}
                onClick={() => setFilter('role', role)}
                className={`rounded-md px-3 py-1 ${
                  selectedRole === role ? 'bg-primary text-white' : 'text-black/60 hover:text-black'
                }`}
              >
                {role ? ROLE_LABELS[role] : 'All roles'}
              </button>
            ))}
          </div>
        </div>

        {(selectedTechnology || selectedRole) && (
          <p className="text-sm text-black/60">
            Showing {visible.length} of {memberships.length} projects
            {selectedTechnology && <> using <span className="font-semibold text-black">{selectedTechnology.name}</span></>}
            {' · '}
            <button type="button" onClick={() => setSearchParams({}, { replace: true })} className="font-semibold text-primary-dark hover:underline">
              Clear
            </button>
          </p>
        )}

        {memberships.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-muted bg-white/60 py-12 text-center text-black/60">
            Not a member of any project yet.
          </p>
        ) : visible.length === 0 ? (
          <p className="rounded-xl border-2 border-dashed border-muted bg-white/60 py-12 text-center text-black/60">
            No projects match the selected filters.
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((membership) => (
              <MembershipCard key={membership.project.id} membership={membership} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

interface ProfileHeroProps {
  profile: UserProfile
  isCurrentUser: boolean
  technologyCount: number
}

function ProfileHero({ profile: { user, memberships }, isCurrentUser, technologyCount }: ProfileHeroProps) {
  const stats = [
    { value: memberships.length, label: memberships.length === 1 ? 'project' : 'projects' },
    { value: memberships.filter((m) => m.role === 'MANAGER').length, label: 'managing' },
    { value: technologyCount, label: technologyCount === 1 ? 'technology' : 'technologies' },
  ]

  return (
    <div className="relative overflow-hidden rounded-2xl bg-charcoal-light px-6 py-6 text-white shadow-lg">
      <div aria-hidden className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-primary/40 blur-3xl" />
      <div aria-hidden className="absolute -bottom-32 left-1/3 h-56 w-56 rounded-full bg-sand/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={user.name} color="bg-primary" size="lg" />
          <div className="min-w-0 space-y-1">
            <h1 className="flex flex-wrap items-center gap-2 text-3xl font-bold">
              {user.name}
              {isCurrentUser && (
                <span className="rounded-md bg-sand px-2 py-0.5 text-xs font-bold tracking-wide text-charcoal uppercase">
                  You
                </span>
              )}
            </h1>
            <p className="truncate text-sm text-white/75">{user.email}</p>
            <p className="text-sm text-sand">Member since {monthFormat.format(new Date(user.createdAt))}</p>
          </div>
        </div>
        <div className="flex gap-3">
          {stats.map(({ value, label }) => (
            <div key={label} className="min-w-24 rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/20">
              <p className="text-2xl font-bold">{value}</p>
              <p className="text-xs text-white/70">{label}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function MembershipCard({ membership: { role, joinedAt, project } }: { membership: Membership }) {
  const technologies = [...project.technologies].sort(compareTechnologies)

  return (
    <article className="relative flex flex-col overflow-hidden rounded-xl bg-white shadow-md ring-1 ring-muted/40 transition hover:-translate-y-0.5 hover:shadow-xl hover:ring-primary">
      <div aria-hidden className="h-1.5 bg-linear-to-r from-primary via-sand to-charcoal-light" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold">
            {/* after:inset-0 rasteže link preko cele kartice */}
            <Link to={`/projects/${project.id}`} className="after:absolute after:inset-0 hover:text-primary-dark">
              {project.name}
            </Link>
          </h3>
          <RoleBadge role={role} />
        </div>
        <p className="text-xs text-black/50">Joined {joinedFormat.format(new Date(joinedAt))}</p>
        <p className="mt-auto border-t border-muted/30 pt-2 text-xs text-black/70">
          {technologies.length ? technologies.map((t) => t.name).join(' · ') : <span className="italic">No technologies</span>}
        </p>
      </div>
    </article>
  )
}
