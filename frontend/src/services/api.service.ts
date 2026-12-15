import type {
  AssignedTask,
  AuthResponse,
  NewTaskInput,
  Project,
  ProjectBoard,
  ProjectInput,
  ProjectMember,
  ProjectRole,
  TaskDetails,
  TaskInput,
  TaskStatus,
  Technology,
  User,
  UserProfile,
  UserRef,
} from '../types/models'
import { graphqlApi } from './graphql-api.service'
import { restApi } from './rest-api.service'

export interface ApiService {
  login(email: string, password: string): Promise<AuthResponse>
  register(name: string, email: string, password: string): Promise<AuthResponse>
  getCurrentUser(): Promise<User>
  getUsers(): Promise<UserRef[]>
  getProjects(limit: number): Promise<Project[]>
  getUserProjects(userId: number): Promise<Project[]>
  createProject(input: ProjectInput): Promise<number>
  updateProject(id: number, input: ProjectInput): Promise<void>
  deleteProject(id: number): Promise<void>
  getProjectBoard(projectId: number): Promise<ProjectBoard>
  updateTaskStatus(taskId: number, status: TaskStatus): Promise<void>
  getUserTasks(userId: number): Promise<AssignedTask[]>
  getTask(taskId: number): Promise<TaskDetails>
  createTask(projectId: number, input: NewTaskInput): Promise<number>
  updateTask(taskId: number, input: TaskInput): Promise<void>
  deleteTask(taskId: number): Promise<void>
  createComment(taskId: number, text: string): Promise<void>
  updateComment(commentId: number, text: string): Promise<void>
  deleteComment(commentId: number): Promise<void>
  getTechnologies(): Promise<Technology[]>
  setProjectTechnology(projectId: number, technologyId: number, version: string): Promise<void>
  removeProjectTechnology(projectId: number, technologyId: number): Promise<void>
  getProjectMembers(projectId: number): Promise<ProjectMember[]>
  setProjectMember(projectId: number, userId: number, role: ProjectRole): Promise<void>
  removeProjectMember(projectId: number, userId: number): Promise<void>
  getUserProfile(userId: number): Promise<UserProfile>
}

export type ApiMode = 'rest' | 'graphql'

const STORAGE_KEY = 'apiMode'

function isApiMode(value: unknown): value is ApiMode {
  return value === 'rest' || value === 'graphql'
}

function initialMode(): ApiMode {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (isApiMode(stored)) return stored
  const fromEnv = import.meta.env.VITE_API_MODE
  return isApiMode(fromEnv) ? fromEnv : 'rest'
}

let currentMode = initialMode()
const listeners = new Set<() => void>()

export function getApiMode(): ApiMode {
  return currentMode
}

export function setApiMode(mode: ApiMode): void {
  currentMode = mode
  localStorage.setItem(STORAGE_KEY, mode)
  listeners.forEach((listener) => listener())
}

export function subscribeToApiMode(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function current(): ApiService {
  return currentMode === 'graphql' ? graphqlApi : restApi
}

// Implementacija se bira pri svakom pozivu, pa prekidač deluje odmah
export const api: ApiService = {
  login: (email, password) => current().login(email, password),
  register: (name, email, password) => current().register(name, email, password),
  getCurrentUser: () => current().getCurrentUser(),
  getUsers: () => current().getUsers(),
  getProjects: (limit) => current().getProjects(limit),
  getUserProjects: (userId) => current().getUserProjects(userId),
  createProject: (input) => current().createProject(input),
  updateProject: (id, input) => current().updateProject(id, input),
  deleteProject: (id) => current().deleteProject(id),
  getProjectBoard: (projectId) => current().getProjectBoard(projectId),
  updateTaskStatus: (taskId, status) => current().updateTaskStatus(taskId, status),
  getUserTasks: (userId) => current().getUserTasks(userId),
  getTask: (taskId) => current().getTask(taskId),
  createTask: (projectId, input) => current().createTask(projectId, input),
  updateTask: (taskId, input) => current().updateTask(taskId, input),
  deleteTask: (taskId) => current().deleteTask(taskId),
  createComment: (taskId, text) => current().createComment(taskId, text),
  updateComment: (commentId, text) => current().updateComment(commentId, text),
  deleteComment: (commentId) => current().deleteComment(commentId),
  getTechnologies: () => current().getTechnologies(),
  setProjectTechnology: (projectId, technologyId, version) =>
    current().setProjectTechnology(projectId, technologyId, version),
  removeProjectTechnology: (projectId, technologyId) => current().removeProjectTechnology(projectId, technologyId),
  getProjectMembers: (projectId) => current().getProjectMembers(projectId),
  setProjectMember: (projectId, userId, role) => current().setProjectMember(projectId, userId, role),
  removeProjectMember: (projectId, userId) => current().removeProjectMember(projectId, userId),
  getUserProfile: (userId) => current().getUserProfile(userId),
}
