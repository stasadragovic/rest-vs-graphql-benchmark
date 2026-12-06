import { useState, type ReactNode } from 'react'
import type { UserRef } from '../types/models'
import Avatar from './Avatar'
import Dropdown, { DropdownSearch } from './Dropdown'

interface OwnerFilterProps {
  // '' = svi projekti, 'me' = moji, inače id korisnika (isto kao ?owner= u URL-u)
  value: string
  users: UserRef[] | undefined
  currentUserId: number | undefined
  onChange: (value: string) => void
}

export default function OwnerFilter({ value, users, currentUserId, onChange }: OwnerFilterProps) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const matches = (label: string) => label.toLowerCase().includes(query)

  const others = (users ?? []).filter((u) => u.id !== currentUserId && matches(u.name))
  const currentLabel =
    value === '' ? 'All projects' : value === 'me' ? 'My projects' : (users?.find((u) => String(u.id) === value)?.name ?? '…')

  return (
    <Dropdown
      label={
        <>
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
            <circle cx="12" cy="8" r="4" />
            <path strokeLinecap="round" d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" />
          </svg>
          <span className="font-normal text-white/70">Owner:</span>
          {currentLabel}
        </>
      }
    >
      {(close) => {
        const pick = (newValue: string) => {
          onChange(newValue)
          setSearch('')
          close()
        }
        return (
          <>
            <DropdownSearch value={search} onChange={setSearch} label="Search owners" />
            <ul className="max-h-80 overflow-y-auto py-1">
              {matches('All projects') && (
                <OwnerOption selected={value === ''} onClick={() => pick('')}>
                  All projects
                </OwnerOption>
              )}
              {matches('My projects') && (
                <OwnerOption selected={value === 'me'} onClick={() => pick('me')}>
                  My projects
                </OwnerOption>
              )}
              {others.length > 0 && (
                <li className="mt-1 border-t border-muted/30 px-3 pt-2 pb-1 text-[11px] font-bold tracking-wide text-black/40 uppercase">
                  Users
                </li>
              )}
              {others.map((u) => (
                <OwnerOption key={u.id} selected={value === String(u.id)} onClick={() => pick(String(u.id))}>
                  <Avatar name={u.name} />
                  {u.name}
                </OwnerOption>
              ))}
              {!matches('All projects') && !matches('My projects') && others.length === 0 && (
                <li className="px-3 py-3 text-center text-sm text-black/50">No matches</li>
              )}
            </ul>
          </>
        )
      }}
    </Dropdown>
  )
}

function OwnerOption({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm hover:bg-primary-light/60 ${
          selected ? 'bg-primary-light font-semibold text-primary-dark' : ''
        }`}
      >
        {children}
        {selected && (
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} className="ml-auto h-4 w-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="m5 12 5 5 9-10" />
          </svg>
        )}
      </button>
    </li>
  )
}
