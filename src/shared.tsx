import { createContext, useContext, type ReactNode } from 'react'
import type { Workspace } from './domain'
import type { Mutation } from './repository'

export type Route = 'overview' | 'observations' | 'board' | 'criteria' | 'findings' | 'storage'
export const WorkspaceContext = createContext<{
  data: Workspace
  actor: string
  go: (route: Route, id?: string) => void
  change: (action: string, target: string, mutate: Mutation, board?: boolean, by?: string) => Promise<boolean>
  perform: (task: () => Promise<void>, success: string) => Promise<boolean>
} | null>(null)

export function useWorkspace() {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('Workspace context is unavailable.')
  return value
}

export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={'badge ' + tone}>{children}</span>
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function PageHeading({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</header>
}
export function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={wide ? 'field wide' : 'field'}>{label}{children}</label>
}
export const readable = (status: string) => ({ afi: 'AFI', inReview: 'In review', strength: 'Strength' }[status] ?? status.charAt(0).toUpperCase() + status.slice(1))
export const values = (select: HTMLSelectElement) => Array.from(select.selectedOptions, option => option.value)
export function download(filename: string, content: string, mime = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
