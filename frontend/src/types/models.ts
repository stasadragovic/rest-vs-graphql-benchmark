export interface User {
  id: number
  name: string
  email: string
  createdAt: string
}

export interface UserRef {
  id: number
  name: string
}

export interface AuthResponse {
  token: string
  user: User
}

export interface Project {
  id: number
  name: string
  description: string | null
  createdAt: string
  owner: UserRef
}

export interface ProjectInput {
  name: string
  description: string | null
}

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'] as const

export type TaskStatus = (typeof TASK_STATUSES)[number]

export const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  DONE: 'Done',
}

export interface TaskSummary {
  id: number
  title: string
  status: TaskStatus
  priority: number
  assignee: UserRef | null
}

export interface ProjectBoard {
  project: Project
  tasks: TaskSummary[]
}
