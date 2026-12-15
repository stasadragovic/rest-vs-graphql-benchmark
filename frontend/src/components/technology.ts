import { TECHNOLOGY_TYPES, type Technology } from '../types/models'

// Po tipu (Frontend, Backend, …), pa po nazivu
export function compareTechnologies(a: Technology, b: Technology): number {
  return TECHNOLOGY_TYPES.indexOf(a.type) - TECHNOLOGY_TYPES.indexOf(b.type) || a.name.localeCompare(b.name)
}
