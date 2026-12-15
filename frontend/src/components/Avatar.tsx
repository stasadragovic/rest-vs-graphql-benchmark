// "Ana Petrović" → "AP"; broj ostaje ceo da se korisnici ne bi mešali: "Korisnik 38" → "K38"
function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => (/^\d+$/.test(word) ? word : word[0]?.toUpperCase()))
    .join('')
}

const SIZES = {
  sm: 'h-7 w-7 text-[10px]',
  lg: 'h-16 w-16 text-xl',
}

interface AvatarProps {
  name: string
  color?: string
  size?: keyof typeof SIZES
}

export default function Avatar({ name, color = 'bg-charcoal', size = 'sm' }: AvatarProps) {
  return (
    <span
      title={name}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${SIZES[size]} ${color}`}
    >
      {initials(name)}
    </span>
  )
}
