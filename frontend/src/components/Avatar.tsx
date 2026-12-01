// "Ana Petrović" → "AP"; broj ostaje ceo da se korisnici ne bi mešali: "Korisnik 38" → "K38"
function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => (/^\d+$/.test(word) ? word : word[0]?.toUpperCase()))
    .join('')
}

export default function Avatar({ name, color = 'bg-charcoal' }: { name: string; color?: string }) {
  return (
    <span
      title={name}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${color}`}
    >
      {initials(name)}
    </span>
  )
}
