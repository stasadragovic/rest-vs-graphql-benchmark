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
