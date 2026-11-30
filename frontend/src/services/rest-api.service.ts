import { getToken, invalidateToken } from '../auth/token-storage'
import type { AuthResponse, Project, User, UserRef } from '../types/models'
import { ApiError } from './api-error'
import type { ApiService } from './api.service'

const BASE_URL = `${import.meta.env.VITE_API_URL}/api`

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken()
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

const toUserRef = ({ id, name }: User): UserRef => ({ id, name })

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
  login: (email, password) => request<AuthResponse>('POST', '/auth/login', { email, password }),

  register: (name, email, password) =>
    request<AuthResponse>('POST', '/auth/register', { name, email, password }),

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
}
