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

export const TECHNOLOGY_TYPES = ['FRONTEND', 'BACKEND', 'DATABASE', 'DEVOPS', 'TESTING'] as const

export type TechnologyType = (typeof TECHNOLOGY_TYPES)[number]

export const TECHNOLOGY_TYPE_LABELS: Record<TechnologyType, string> = {
  FRONTEND: 'Frontend',
  BACKEND: 'Backend',
  DATABASE: 'Database',
  DEVOPS: 'DevOps',
  TESTING: 'Testing',
}

export interface Technology {
  id: number
  name: string
  type: TechnologyType
}

export interface ProjectTechnology {
  technology: Technology
  version: string
}

export const PROJECT_ROLES = ['MANAGER', 'DEVELOPER', 'TESTER', 'DESIGNER'] as const

export type ProjectRole = (typeof PROJECT_ROLES)[number]

export const ROLE_LABELS: Record<ProjectRole, string> = {
  MANAGER: 'Manager',
  DEVELOPER: 'Developer',
  TESTER: 'Tester',
  DESIGNER: 'Designer',
}

export interface ProjectMember {
  user: UserRef
  role: ProjectRole
  joinedAt: string
}

export interface ProjectBoard {
  project: Project
  tasks: TaskSummary[]
  technologies: ProjectTechnology[]
}

// Profil prikazuje samo nazive tehnologija, bez verzija
export interface Membership {
  role: ProjectRole
  joinedAt: string
  project: { id: number; name: string; technologies: Technology[] }
}

export interface UserProfile {
  user: User
  memberships: Membership[]
}

export interface AssignedTask {
  id: number
  title: string
  status: TaskStatus
  priority: number
  dueDate: string | null
  project: { id: number; name: string }
}

export interface Comment {
  id: number
  text: string
  createdAt: string
  author: UserRef
}

export interface TaskDetails {
  id: number
  title: string
  description: string | null
  status: TaskStatus
  priority: number
  dueDate: string | null
  createdAt: string
  updatedAt: string
  project: { id: number; name: string }
  assignee: UserRef | null
  comments: Comment[]
}

// Novi zadatak backend uvek stavlja u TODO, pa status nije deo unosa
export interface NewTaskInput {
  title: string
  description: string | null
  priority: number
  assigneeId: number | null
  dueDate: string | null
}

export interface TaskInput extends NewTaskInput {
  status: TaskStatus
}
