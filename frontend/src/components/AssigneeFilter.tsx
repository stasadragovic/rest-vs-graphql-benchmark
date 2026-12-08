import { useState } from 'react'
import type { AssigneeKey, AssigneeOption } from './assignee'
import Avatar from './Avatar'
import Dropdown, { DropdownSearch } from './Dropdown'

interface AssigneeFilterProps {
  options: AssigneeOption[]
  currentUserId: number | undefined
  selected: AssigneeKey[]
  onToggle: (key: AssigneeKey) => void
}

export default function AssigneeFilter({ options, currentUserId, selected, onToggle }: AssigneeFilterProps) {
  const [search, setSearch] = useState('')
  const visible = options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase()))

  return (
    <Dropdown
      label={
        <>
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
            <path strokeLinejoin="round" d="M4 5h16l-6 7.5V19l-4-2v-4.5L4 5Z" />
          </svg>
          Assignees
          {selected.length > 0 && <span className="rounded-full bg-sand px-2 text-xs text-charcoal">{selected.length}</span>}
        </>
      }
    >
      {() => (
        <>
          <DropdownSearch value={search} onChange={setSearch} label="Search assignees" />
          <ul className="max-h-72 overflow-y-auto py-1">
            {visible.map((option) => (
              <li key={option.key}>
                <label className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-primary-light/60">
                  <input
                    type="checkbox"
                    checked={selected.includes(option.key)}
                    onChange={() => onToggle(option.key)}
                    className="accent-primary"
                  />
                  <OptionAvatar option={option} currentUserId={currentUserId} />
                  <span className="flex-1 truncate">{option.label}</span>
                  <span className="text-xs text-black/50">{option.count}</span>
                </label>
              </li>
            ))}
            {visible.length === 0 && <li className="px-3 py-3 text-center text-sm text-black/50">No matches</li>}
          </ul>
        </>
      )}
    </Dropdown>
  )
}

interface AssigneeChipsProps {
  options: AssigneeOption[]
  currentUserId: number | undefined
  selected: AssigneeKey[]
  onToggle: (key: AssigneeKey) => void
}

// Izabrani zaduženi kao čipovi; × uklanja jednog
export function AssigneeChips({ options, currentUserId, selected, onToggle }: AssigneeChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {selected.map((key) => {
        const option = options.find((o) => o.key === key)
        if (!option) return null
        return (
          <span
            key={key}
            className="flex items-center gap-1.5 rounded-full bg-white py-0.5 pr-1 pl-0.5 text-xs font-semibold shadow-sm ring-1 ring-muted/60"
          >
            <OptionAvatar option={option} currentUserId={currentUserId} />
            {option.label}
            <button
              type="button"
              onClick={() => onToggle(key)}
              aria-label={`Remove ${option.label}`}
              className="rounded-full px-1.5 text-black/50 hover:bg-primary-light hover:text-primary-dark"
            >
              ×
            </button>
          </span>
        )
      })}
    </div>
  )
}

function OptionAvatar({ option, currentUserId }: { option: AssigneeOption; currentUserId: number | undefined }) {
  if (!option.user) {
    return (
      <span
        aria-hidden
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted-light text-xs text-black/50 ring-1 ring-muted"
      >
        —
      </span>
    )
  }
  return <Avatar name={option.user.name} color={option.user.id === currentUserId ? 'bg-primary' : 'bg-charcoal'} />
}
