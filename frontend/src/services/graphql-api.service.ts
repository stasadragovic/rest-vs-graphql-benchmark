import { getToken, invalidateToken } from '../auth/token-storage'
import type {
  AssignedTask,
  AuthResponse,
  Comment,
  Project,
  ProjectRole,
  TaskDetails,
  TaskSummary,
  Technology,
  User,
  UserRef,
} from '../types/models'
import { ApiError } from './api-error'
import type { ApiService } from './api.service'

const URL = `${import.meta.env.VITE_API_URL}/graphql`

interface GraphQlError {
  message: string
  extensions?: { classification?: string }
}

// GraphQL ID stiže kao string; pretvaramo ga u broj da tipovi budu isti kao kod REST-a
interface GqlUser extends Omit<User, 'id'> {
  id: string
}

interface GqlUserRef {
  id: string
  name: string
}

interface GqlProject extends Omit<Project, 'id' | 'owner'> {
  id: string
}

interface GqlTaskSummary extends Omit<TaskSummary, 'id' | 'assignee'> {
  id: string
  assignee: GqlUserRef | null
}

interface GqlAssignedTask extends Omit<AssignedTask, 'id' | 'project'> {
  id: string
  project: { id: string; name: string }
}

interface GqlComment extends Omit<Comment, 'id' | 'author'> {
  id: string
  author: GqlUserRef
}

interface GqlTaskDetails extends Omit<TaskDetails, 'id' | 'project' | 'assignee' | 'comments'> {
  id: string
  project: { id: string; name: string }
  assignee: GqlUserRef | null
  comments: GqlComment[]
}

interface GqlTechnology extends Omit<Technology, 'id'> {
  id: string
}

interface GqlProjectTechnology {
  version: string
  technology: GqlTechnology
}

interface GqlProjectMember {
  role: ProjectRole
  joinedAt: string
  user: GqlUserRef
}

interface GqlMembership {
  role: ProjectRole
  joinedAt: string
  project: { id: string; name: string; technologies: { technology: GqlTechnology }[] }
}

const toUser = (user: GqlUser): User => ({ ...user, id: Number(user.id) })

const toTechnology = (technology: GqlTechnology): Technology => ({ ...technology, id: Number(technology.id) })

const toUserRef = ({ id, name }: GqlUserRef): UserRef => ({ id: Number(id), name })

const toProject = (project: GqlProject, owner: UserRef): Project => ({
  ...project,
  id: Number(project.id),
  owner,
})

const toTaskSummary = (task: GqlTaskSummary): TaskSummary => ({
  ...task,
  id: Number(task.id),
  assignee: task.assignee && toUserRef(task.assignee),
})

const USER_FIELDS = 'id name email createdAt'
const PROJECT_FIELDS = 'id name description createdAt'
const TECHNOLOGY_FIELDS = 'id name type'

// auth: false za prijavu i registraciju – stari, istekao token bi Spring Security odbio sa 401
// i pre nego što GraphQL proveri email i lozinku
async function request<T>(query: string, variables?: Record<string, unknown>, auth = true): Promise<T> {
  const token = auth ? getToken() : null
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  })

  // Neispravan ili istekao token odbija Spring Security pre GraphQL-a, pa stiže HTTP 401
  if (response.status === 401 && token) {
    invalidateToken()
    throw new ApiError('Your session has expired. Please log in again.')
  }

  const result: { data?: T; errors?: GraphQlError[] } | null = await response.json().catch(() => null)
  const error = result?.errors?.[0]

  if (error) {
    const unauthorized = error.extensions?.classification === 'UNAUTHORIZED'
    if (unauthorized && token) {
      invalidateToken()
      throw new ApiError('Your session has expired. Please log in again.')
    }
    throw new ApiError(error.message)
  }

  if (!response.ok || !result?.data) {
    throw new ApiError(`Request failed (${response.status})`)
  }
  return result.data
}

interface GqlAuthPayload {
  token: string
  user: GqlUser
}

const toAuthResponse = ({ token, user }: GqlAuthPayload): AuthResponse => ({ token, user: toUser(user) })

export const graphqlApi: ApiService = {
  login: async (email, password) => {
    const data = await request<{ login: GqlAuthPayload }>(
      `mutation Login($email: String!, $password: String!) {
        login(email: $email, password: $password) { token user { ${USER_FIELDS} } }
      }`,
      { email, password },
      false,
    )
    return toAuthResponse(data.login)
  },

  register: async (name, email, password) => {
    const data = await request<{ register: GqlAuthPayload }>(
      `mutation Register($input: RegisterInput!) {
        register(input: $input) { token user { ${USER_FIELDS} } }
      }`,
      { input: { name, email, password } },
      false,
    )
    return toAuthResponse(data.register)
  },

  getCurrentUser: async () => {
    const data = await request<{ me: GqlUser }>(`query Me { me { ${USER_FIELDS} } }`)
    return toUser(data.me)
  },

  getUsers: async () => {
    const data = await request<{ users: GqlUserRef[] }>('query Users { users { id name } }')
    return data.users.map(toUserRef)
  },

  getProjects: async (limit) => {
    const data = await request<{ projects: (GqlProject & { owner: GqlUserRef })[] }>(
      `query Projects($limit: Int!) {
        projects(limit: $limit) { ${PROJECT_FIELDS} owner { id name } }
      }`,
      { limit },
    )
    return data.projects.map((project) => toProject(project, toUserRef(project.owner)))
  },

  // Vlasnik je sam korisnik, pa se ne traži ponovo za svaki projekat
  getUserProjects: async (userId) => {
    const data = await request<{ user: (GqlUserRef & { ownedProjects: GqlProject[] }) | null }>(
      `query UserProjects($id: ID!) {
        user(id: $id) { id name ownedProjects { ${PROJECT_FIELDS} } }
      }`,
      { id: userId },
    )
    // REST za nepostojećeg korisnika vraća 404, GraphQL vraća null – poruka je ista
    if (!data.user) throw new ApiError(`User ${userId} not found`)
    const owner = toUserRef(data.user)
    return data.user.ownedProjects.map((project) => toProject(project, owner))
  },

  createProject: async (input) => {
    const data = await request<{ createProject: { id: string } }>(
      `mutation CreateProject($input: ProjectInput!) {
        createProject(input: $input) { id }
      }`,
      { input },
    )
    return Number(data.createProject.id)
  },

  updateProject: async (id, input) => {
    await request(
      `mutation UpdateProject($id: ID!, $input: ProjectInput!) {
        updateProject(id: $id, input: $input) { id }
      }`,
      { id, input },
    )
  },

  deleteProject: async (id) => {
    await request('mutation DeleteProject($id: ID!) { deleteProject(id: $id) }', { id })
  },

  getProjectBoard: async (projectId) => {
    const data = await request<{
      project:
        | (GqlProject & { owner: GqlUserRef; tasks: GqlTaskSummary[]; technologies: GqlProjectTechnology[] })
        | null
    }>(
      `query ProjectBoard($id: ID!) {
        project(id: $id) {
          ${PROJECT_FIELDS}
          owner { id name }
          tasks { id title status priority assignee { id name } }
          technologies { version technology { ${TECHNOLOGY_FIELDS} } }
        }
      }`,
      { id: projectId },
    )
    if (!data.project) throw new ApiError(`Project ${projectId} not found`)
    // Ugnežđene liste se izdvajaju, da ne bi ostale i u objektu projekta
    const { owner, tasks, technologies, ...project } = data.project
    return {
      project: toProject(project, toUserRef(owner)),
      tasks: tasks.map(toTaskSummary),
      technologies: technologies.map(({ version, technology }) => ({
        version,
        technology: toTechnology(technology),
      })),
    }
  },

  updateTaskStatus: async (taskId, status) => {
    await request(
      `mutation UpdateTaskStatus($id: ID!, $status: TaskStatus!) {
        updateTaskStatus(id: $id, status: $status) { id }
      }`,
      { id: taskId, status },
    )
  },

  getUserTasks: async (userId) => {
    const data = await request<{ user: { assignedTasks: GqlAssignedTask[] } | null }>(
      `query UserTasks($id: ID!) {
        user(id: $id) {
          assignedTasks { id title status priority dueDate project { id name } }
        }
      }`,
      { id: userId },
    )
    if (!data.user) throw new ApiError(`User ${userId} not found`)
    return data.user.assignedTasks.map((task) => ({
      ...task,
      id: Number(task.id),
      project: { id: Number(task.project.id), name: task.project.name },
    }))
  },

  getTask: async (taskId) => {
    const data = await request<{ task: GqlTaskDetails | null }>(
      `query TaskDetails($id: ID!) {
        task(id: $id) {
          id title description status priority dueDate createdAt updatedAt
          project { id name }
          assignee { id name }
          comments { id text createdAt author { id name } }
        }
      }`,
      { id: taskId },
    )
    if (!data.task) throw new ApiError(`Task ${taskId} not found`)
    const { task } = data
    return {
      ...task,
      id: Number(task.id),
      project: { id: Number(task.project.id), name: task.project.name },
      assignee: task.assignee && toUserRef(task.assignee),
      comments: task.comments.map((comment) => ({
        ...comment,
        id: Number(comment.id),
        author: toUserRef(comment.author),
      })),
    }
  },

  createTask: async (projectId, input) => {
    const data = await request<{ createTask: { id: string } }>(
      `mutation CreateTask($projectId: ID!, $input: CreateTaskInput!) {
        createTask(projectId: $projectId, input: $input) { id }
      }`,
      { projectId, input },
    )
    return Number(data.createTask.id)
  },

  updateTask: async (taskId, input) => {
    await request(
      `mutation UpdateTask($id: ID!, $input: UpdateTaskInput!) {
        updateTask(id: $id, input: $input) { id }
      }`,
      { id: taskId, input },
    )
  },

  deleteTask: async (taskId) => {
    await request('mutation DeleteTask($id: ID!) { deleteTask(id: $id) }', { id: taskId })
  },

  createComment: async (taskId, text) => {
    await request(
      `mutation CreateComment($taskId: ID!, $text: String!) {
        createComment(taskId: $taskId, text: $text) { id }
      }`,
      { taskId, text },
    )
  },

  updateComment: async (commentId, text) => {
    await request(
      `mutation UpdateComment($id: ID!, $text: String!) {
        updateComment(id: $id, text: $text) { id }
      }`,
      { id: commentId, text },
    )
  },

  deleteComment: async (commentId) => {
    await request('mutation DeleteComment($id: ID!) { deleteComment(id: $id) }', { id: commentId })
  },

  getTechnologies: async () => {
    const data = await request<{ technologies: GqlTechnology[] }>(
      `query Technologies { technologies { ${TECHNOLOGY_FIELDS} } }`,
    )
    return data.technologies.map(toTechnology)
  },

  setProjectTechnology: async (projectId, technologyId, version) => {
    await request(
      `mutation SetProjectTechnology($projectId: ID!, $technologyId: ID!, $version: String!) {
        setProjectTechnology(projectId: $projectId, technologyId: $technologyId, version: $version) { version }
      }`,
      { projectId, technologyId, version },
    )
  },

  removeProjectTechnology: async (projectId, technologyId) => {
    await request(
      `mutation RemoveProjectTechnology($projectId: ID!, $technologyId: ID!) {
        removeProjectTechnology(projectId: $projectId, technologyId: $technologyId)
      }`,
      { projectId, technologyId },
    )
  },

  getProjectMembers: async (projectId) => {
    const data = await request<{ project: { members: GqlProjectMember[] } | null }>(
      `query ProjectMembers($id: ID!) {
        project(id: $id) { members { role joinedAt user { id name } } }
      }`,
      { id: projectId },
    )
    if (!data.project) throw new ApiError(`Project ${projectId} not found`)
    return data.project.members.map((member) => ({ ...member, user: toUserRef(member.user) }))
  },

  setProjectMember: async (projectId, userId, role) => {
    await request(
      `mutation SetProjectMember($projectId: ID!, $userId: ID!, $role: ProjectRole!) {
        setProjectMember(projectId: $projectId, userId: $userId, role: $role) { role }
      }`,
      { projectId, userId, role },
    )
  },

  removeProjectMember: async (projectId, userId) => {
    await request(
      `mutation RemoveProjectMember($projectId: ID!, $userId: ID!) {
        removeProjectMember(projectId: $projectId, userId: $userId)
      }`,
      { projectId, userId },
    )
  },

  getUserProfile: async (userId) => {
    const data = await request<{ user: (GqlUser & { memberships: GqlMembership[] }) | null }>(
      `query UserProfile($id: ID!) {
        user(id: $id) {
          ${USER_FIELDS}
          memberships {
            role joinedAt
            project { id name technologies { technology { ${TECHNOLOGY_FIELDS} } } }
          }
        }
      }`,
      { id: userId },
    )
    if (!data.user) throw new ApiError(`User ${userId} not found`)
    const { memberships, ...user } = data.user
    return {
      user: toUser(user),
      memberships: memberships.map(({ role, joinedAt, project }) => ({
        role,
        joinedAt,
        project: {
          id: Number(project.id),
          name: project.name,
          technologies: project.technologies.map(({ technology }) => toTechnology(technology)),
        },
      })),
    }
  },
}
