import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import AuthProvider from './auth/AuthProvider'
import RequireAuth from './auth/RequireAuth'
import Layout from './components/Layout'
import BoardPage from './pages/BoardPage'
import ErrorPage from './pages/ErrorPage'
import LoginPage from './pages/LoginPage'
import MyTasksPage from './pages/MyTasksPage'
import ProfilePage from './pages/ProfilePage'
import ProjectsPage from './pages/ProjectsPage'
import RegisterPage from './pages/RegisterPage'
import TaskPage from './pages/TaskPage'

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/',
        element: <Layout />,
        children: [
          {
            // Greška u stranici prikazuje ErrorPage, a zaglavlje aplikacije ostaje
            errorElement: <ErrorPage />,
            children: [
              { index: true, element: <Navigate to="/projects" replace /> },
              { path: 'projects', element: <ProjectsPage /> },
              { path: 'projects/:projectId', element: <BoardPage /> },
              { path: 'tasks/:taskId', element: <TaskPage /> },
              { path: 'my-tasks', element: <MyTasksPage /> },
              { path: 'users/:userId', element: <ProfilePage /> },
              { path: '*', element: <ErrorPage /> },
            ],
          },
        ],
      },
    ],
  },
])

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
