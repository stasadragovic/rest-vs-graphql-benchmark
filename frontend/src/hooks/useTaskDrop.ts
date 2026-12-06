import { useState, type DragEvent } from 'react'

// Pretvara element u mesto gde se može spustiti prevučen zadatak (id stiže kroz dataTransfer)
export function useTaskDrop(onDrop: (taskId: number) => void) {
  const [dragOver, setDragOver] = useState(false)

  const dropProps = {
    // preventDefault u dragOver je znak browser-u da se ovde sme spustiti
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragEnter: () => setDragOver(true),
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const taskId = Number(e.dataTransfer.getData('text/plain'))
      if (taskId) onDrop(taskId)
    },
  }

  return { dragOver, dropProps }
}
