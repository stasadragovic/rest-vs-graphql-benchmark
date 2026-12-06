import { getToken, invalidateToken } from '../auth/token-storage'
import type { AuthResponse, Project, TaskStatus, TaskSummary, User, UserRef } from '../types/models'
import { ApiError } from './api-error'
import type { ApiService } from './api.service'

const BASE_URL = `${import.meta.env.VITE_API_URL}/api`

// auth: false za prijavu i registraciju – stari, istekao token bi Spring Security odbio sa 401
// i pre nego što proveri email i lozinku
async function request<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const token = auth ? getToken() : null
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  })

  if (response.ok) {
    return (response.status === 204 ? undefined : await response.json()) as T
  }

  // Bez tokena 401 znači pogrešan email/lozinku, a ne istek prijave
  if (response.status === 401 && token) {
    invalidateToken()
    throw new ApiError('Your session has expired. Please log in again.')
  }

  const problem = await response.json().catch(() => null)
  throw new ApiError(problem?.detail ?? `Request failed (${response.status})`)
}

interface ProjectDto {
  id: number
  name: string
  description: string | null
  ownerId: number
  createdAt: string
}

interface TaskDto {
  id: number
  projectId: number
  title: string
  description: string | null
  status: TaskStatus
  priority: number
  assigneeId: number | null
  dueDate: string | null
  createdAt: string
  updatedAt: string
}

interface CommentDto {
  id: number
  taskId: number
  authorId: number
  text: string
  createdAt: string
}

const toUserRef = ({ id, name }: User): UserRef => ({ id, name })

const toTaskSummary = (task: TaskDto, users: Map<number, UserRef>): TaskSummary => ({
  id: task.id,
  title: task.title,
  status: task.status,
  priority: task.priority,
  assignee: task.assigneeId === null ? null : users.get(task.assigneeId)!,
})

const toProject = (project: ProjectDto, owner: UserRef): Project => ({
  id: project.id,
  name: project.name,
  description: project.description,
  createdAt: project.createdAt,
  owner,
})

// Jedan poziv za sve potrebne korisnike, umesto po jedan za svakog
async function getUsersByIds(ids: number[]): Promise<Map<number, UserRef>> {
  const uniqueIds = [...new Set(ids)]
  if (uniqueIds.length === 0) return new Map()
  const users = await request<User[]>('GET', `/users?ids=${uniqueIds.join(',')}`)
  return new Map(users.map((user) => [user.id, toUserRef(user)]))
}

export const restApi: ApiService = {
  login: (email, password) => request<AuthResponse>('POST', '/auth/login', { email, password }, false),

  register: (name, email, password) =>
    request<AuthResponse>('POST', '/auth/register', { name, email, password }, false),

  getCurrentUser: () => request<User>('GET', '/users/me'),

  getUsers: async () => (await request<User[]>('GET', '/users')).map(toUserRef),

  getProjects: async (limit) => {
    const projects = await request<ProjectDto[]>('GET', `/projects?limit=${limit}`)
    const owners = await getUsersByIds(projects.map((project) => project.ownerId))
    return projects.map((project) => toProject(project, owners.get(project.ownerId)!))
  },

  getUserProjects: async (userId) => {
    const [user, projects] = await Promise.all([
      request<User>('GET', `/users/${userId}`),
      request<ProjectDto[]>('GET', `/users/${userId}/projects`),
    ])
    return projects.map((project) => toProject(project, toUserRef(user)))
  },

  createProject: async (input) => (await request<ProjectDto>('POST', '/projects', input)).id,

  updateProject: async (id, input) => {
    await request<ProjectDto>('PUT', `/projects/${id}`, input)
  },

  deleteProject: (id) => request<void>('DELETE', `/projects/${id}`),

  // Projekat i zadaci ne zavise jedan od drugog (paralelno); korisnici zavise od oba
  getProjectBoard: async (projectId) => {
    const [project, tasks] = await Promise.all([
      request<ProjectDto>('GET', `/projects/${projectId}`),
      request<TaskDto[]>('GET', `/projects/${projectId}/tasks`),
    ])
    const assigneeIds = tasks.map((task) => task.assigneeId).filter((id) => id !== null)
    const users = await getUsersByIds([project.ownerId, ...assigneeIds])
    return {
      project: toProject(project, users.get(project.ownerId)!),
      tasks: tasks.map((task) => toTaskSummary(task, users)),
    }
  },

  updateTaskStatus: async (taskId, status) => {
    await request<TaskDto>('PATCH', `/tasks/${taskId}/status`, { status })
  },

  // Projekti se traže jednim pozivom, tek kad se iz zadataka saznaju njihovi id-jevi
  getUserTasks: async (userId) => {
    const tasks = await request<TaskDto[]>('GET', `/users/${userId}/tasks`)
    const projectIds = [...new Set(tasks.map((task) => task.projectId))]
    const projects =
      projectIds.length === 0 ? [] : await request<ProjectDto[]>('GET', `/projects?ids=${projectIds.join(',')}`)
    const projectNames = new Map(projects.map((project) => [project.id, project.name]))
    return tasks.map((task) => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      project: { id: task.projectId, name: projectNames.get(task.projectId)! },
    }))
  },

  // Zadatak i komentari paralelno; projekat i korisnici tek kad se znaju njihovi id-jevi
  getTask: async (taskId) => {
    const [task, comments] = await Promise.all([
      request<TaskDto>('GET', `/tasks/${taskId}`),
      request<CommentDto[]>('GET', `/tasks/${taskId}/comments`),
    ])
    const userIds = comments.map((comment) => comment.authorId)
    if (task.assigneeId !== null) userIds.push(task.assigneeId)
    const [project, users] = await Promise.all([
      request<ProjectDto>('GET', `/projects/${task.projectId}`),
      getUsersByIds(userIds),
    ])
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      project: { id: project.id, name: project.name },
      assignee: task.assigneeId === null ? null : users.get(task.assigneeId)!,
      comments: comments.map((comment) => ({
        id: comment.id,
        text: comment.text,
        createdAt: comment.createdAt,
        author: users.get(comment.authorId)!,
      })),
    }
  },

  createTask: async (projectId, input) =>
    (await request<TaskDto>('POST', `/projects/${projectId}/tasks`, input)).id,

  updateTask: async (taskId, input) => {
    await request<TaskDto>('PUT', `/tasks/${taskId}`, input)
  },

  deleteTask: (taskId) => request<void>('DELETE', `/tasks/${taskId}`),

  createComment: async (taskId, text) => {
    await request<CommentDto>('POST', `/tasks/${taskId}/comments`, { text })
  },

  updateComment: async (commentId, text) => {
    await request<CommentDto>('PUT', `/comments/${commentId}`, { text })
  },

  deleteComment: (commentId) => request<void>('DELETE', `/comments/${commentId}`),
}
