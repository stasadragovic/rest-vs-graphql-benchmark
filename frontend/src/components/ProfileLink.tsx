import { Link } from 'react-router'
import type { UserRef } from '../types/models'

// Ime korisnika kao link ka njegovom profilu; boju nasleđuje od okoline
export default function ProfileLink({ user, className = '' }: { user: UserRef; className?: string }) {
  return (
    <Link to={`/users/${user.id}`} className={`hover:underline ${className}`}>
      {user.name}
    </Link>
  )
}
