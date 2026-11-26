import Dexie, { liveQuery, type EntityTable } from 'dexie'
import { now, parseWorkspace, requireThat, seed, type Workspace } from './domain'

export type Mutation = (data: Workspace) => void
export interface WorkspaceRepository {
  initialize(): Promise<void>
  watch(onData: (data: Workspace) => void, onError: (error: unknown) => void): () => void
  change(action: string, target: string, actor: string, mutate: Mutation, board?: boolean): Promise<void>
  replace(input: unknown, actor: string, reset?: boolean): Promise<void>
  undo(actor: string): Promise<void>
  export(actor: string): Promise<Workspace>
}

class LocalWorkspace extends Dexie {
  state!: EntityTable<{ key: string; data: Workspace }, 'key'>
  constructor() {
    super('affinitize-evaluation')
    this.version(1).stores({ state: '&key' })
    this.version(2).stores({ state: '&key' }).upgrade(tx =>
      tx.table('state').toCollection().modify(row => { row.data = parseWorkspace(row.data) }))
  }
}
const db = new LocalWorkspace()
const key = 'workspace'

function audit(data: Workspace, actor: string, action: string, target: string) {
  data.audit.push({ id: crypto.randomUUID(), at: now(), actor: actor.trim() || 'Local evaluator', action, target })
}

export const repository: WorkspaceRepository = {
  async initialize() {
    await db.transaction('rw', db.state, async () => {
      if (!(await db.state.get(key))) await db.state.add({ key, data: seed() })
    })
  },
  watch(onData, onError) {
    const subscription = liveQuery(async () => {
      const row = await db.state.get(key)
      requireThat(row, 'Workspace is unavailable.')
      return row.data
    }).subscribe({ next: onData, error: onError })
    return () => subscription.unsubscribe()
  },
  async change(action, target, actor, mutate, board = false) {
    await db.transaction('rw', db.state, async () => {
      const row = await db.state.get(key)
      requireThat(row, 'Workspace is unavailable.')
      const { data } = row
      data.writeVersion++
      if (board) {
        data.undo.push({ groups: structuredClone(data.groups), findings: structuredClone(data.findings), rejectedSuggestions: [...data.rejectedSuggestions], label: action, guard: data.writeVersion })
        data.undo = data.undo.slice(-30)
      } else if (action === 'Export finding') {
        const snapshot = data.undo.at(-1)
        if (snapshot?.guard === data.writeVersion - 1) snapshot.guard++
      } else {
        data.undo = []
      }
      mutate(data)
      audit(data, actor, action, target)
      await db.state.put({ key, data: parseWorkspace(data) })
    })
  },
  async replace(input, actor, reset = false) {
    const data = reset ? seed() : parseWorkspace(input)
    data.undo = []
    audit(data, actor, reset ? 'Reset demonstration' : 'Import workspace', data.evaluation.id)
    await db.state.put({ key, data })
  },
  async export(actor) {
    return db.transaction('rw', db.state, async () => {
      const row = await db.state.get(key)
      requireThat(row, 'Workspace is unavailable.')
      audit(row.data, actor, 'Export workspace', row.data.evaluation.id)
      await db.state.put(row)
      return { ...row.data, undo: [] }
    })
  },
  async undo(actor) {
    await db.transaction('rw', db.state, async () => {
      const row = await db.state.get(key)
      requireThat(row, 'Workspace is unavailable.')
      const { data } = row
      const snapshot = data.undo.pop()
      requireThat(snapshot && snapshot.guard === data.writeVersion, 'There is no board change to undo.')
      data.groups = snapshot.groups
      data.findings = snapshot.findings
      data.rejectedSuggestions = snapshot.rejectedSuggestions ?? []
      const previous = data.undo.at(-1)
      data.writeVersion++
      if (previous) previous.guard = data.writeVersion
      audit(data, actor, 'Undo board change', snapshot.label)
      await db.state.put({ key, data: parseWorkspace(data) })
    })
  },
}
