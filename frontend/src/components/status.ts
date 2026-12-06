import type { TaskStatus } from '../types/models'

export const STATUS_HEADERS: Record<TaskStatus, string> = {
  TODO: 'bg-charcoal-light text-white',
  IN_PROGRESS: 'bg-sand text-charcoal',
  DONE: 'bg-primary-dark text-white',
}