import { useEffect, useRef, useState, type ReactNode } from 'react'

// Širina liste u px – mora da odgovara klasi w-72
const PANEL_WIDTH = 288

interface DropdownProps {
  // Sadržaj dugmeta (ikonica, tekst, bedž); strelica se dodaje sama
  label: ReactNode
  // close() zatvara listu, npr. posle izbora jedne opcije
  children: (close: () => void) => ReactNode
}

// Dugme sa padajućom listom, za tamni hero deo stranice
export default function Dropdown({ label, children }: DropdownProps) {
  const ref = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  const [alignRight, setAlignRight] = useState(false)

  const close = () => setOpen(false)

  // <details> se sam otvara klikom; zatvaranje klikom van liste i na Esc dodajemo ručno
  useEffect(() => {
    if (!open) return
    function handle(e: MouseEvent | KeyboardEvent) {
      const outside = e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      if (outside) setOpen(false)
    }
    document.addEventListener('mousedown', handle)
    document.addEventListener('keydown', handle)
    return () => {
      document.removeEventListener('mousedown', handle)
      document.removeEventListener('keydown', handle)
    }
  }, [open])

  return (
    // open je u stanju; onToggle ga usklađuje kad korisnik klikne na dugme
    <details
      ref={ref}
      open={open}
      onToggle={(e) => {
        const details = e.currentTarget
        // Lista se širi udesno od dugmeta, osim ako tako ne bi stala na ekran
        if (details.open) setAlignRight(details.getBoundingClientRect().left + PANEL_WIDTH > window.innerWidth - 16)
        setOpen(details.open)
      }}
      className="relative"
    >
      <summary
        className={`flex cursor-pointer list-none items-center gap-2 rounded-md px-4 py-2 text-sm font-bold text-white shadow ring-1 ring-white/30 transition hover:bg-white/20 [&::-webkit-details-marker]:hidden ${
          open ? 'bg-white/20' : 'bg-white/10'
        }`}
      >
        {label}
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div
        className={`absolute z-30 mt-2 w-72 overflow-hidden rounded-xl bg-white text-black shadow-xl ring-1 ring-muted/40 ${
          alignRight ? 'right-0' : 'left-0'
        }`}
      >
        {children(close)}
      </div>
    </details>
  )
}

export function DropdownSearch({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <div className="border-b border-muted/30 p-2">
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search…"
        aria-label={label}
        className="w-full rounded-md border border-muted px-3 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
      />
    </div>
  )
}
