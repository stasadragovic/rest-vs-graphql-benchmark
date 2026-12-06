import { useState } from 'react'
import { errorMessage } from '../services/api-error'
import { api } from '../services/api.service'
import type { TaskStatus } from '../types/models'

interface MovableTask {
  id: number
  title: string
  status: TaskStatus
}

// Optimistična promena statusa: zadatak se pomera odmah, a vraća se ako backend odbije izmenu
export function useTaskStatusChange<T extends MovableTask>(serverTasks: T[] | undefined) {
  // Status koji je korisnik izabrao, pre nego što backend potvrdi
  const [moved, setMoved] = useState<Record<number, TaskStatus>>({})
  const [moveError, setMoveError] = useState<string | null>(null)

  const tasks = serverTasks?.map((task) => (moved[task.id] ? { ...task, status: moved[task.id] } : task)) ?? []

  async function moveTask(taskId: number, status: TaskStatus) {
    const task = tasks.find((t) => t.id === taskId)
    if (!task || task.status === status) return

    setMoveError(null)
    setMoved((m) => ({ ...m, [taskId]: status }))
    try {
      await api.updateTaskStatus(taskId, status)
    } catch (e) {
      // Vraća zadatak samo ako ga u međuvremenu nije pomerio na drugo mesto
      setMoved((m) => (m[taskId] === status ? { ...m, [taskId]: task.status } : m))
      setMoveError(`Couldn't move "${task.title}": ${errorMessage(e)}`)
    }
  }

  return { tasks, moveTask, moveError }
}
