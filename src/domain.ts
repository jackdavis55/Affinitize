import { z } from 'zod'
import fixture from '../sample_evaluation.json'
import library from '../evaluation_criteria.json'

const required = z.string().refine(value => value.trim().length > 0, 'Required text is missing')
const timestamp = z.iso.datetime()
const ids = z.array(required).default([])
const dates = { createdAt: timestamp.optional(), updatedAt: timestamp.optional(), archivedAt: timestamp.optional() }
const identified = { id: required, displayId: required.optional(), ...dates }
const validation = z.object({ reviewer: required, rationale: required, at: timestamp, fictional: z.boolean().optional() })
export const polarity = z.enum(['gap', 'positive', 'uncertain'])
export const findingType = z.enum(['afi', 'strength'])
export const observation = z.object({
  ...identified, eventId: required,
  date: z.string().refine(value => z.iso.date().safeParse(value).success || z.iso.datetime({ local: true, offset: true }).safeParse(value.length === 16 ? value + ':00' : value).success, 'Use a valid observation date and time'),
  observerId: required, function: required, activity: required, location: z.string().default(''),
  facts: required, expectedStandard: required.default('unknown'), context: z.string().default(''),
  consequence: z.string().default(''), status: z.enum(['draft', 'submitted', 'validated', 'archived']),
  fictional: z.boolean().default(true), revision: z.number().int().positive().default(1),
  validation: validation.optional(),
  revisions: z.array(z.object({ revision: z.number().int().positive(), facts: required, expectedStandard: required, at: timestamp, actor: required, validation: validation.optional() })).default([]),
})
export const aspect = z.object({
  ...identified, observationId: required, excerpt: required, summary: required, polarity,
  criterionIds: ids, status: z.enum(['pending', 'validated', 'stale', 'archived']),
  sourceRevision: z.number().int().positive().default(1), validation: validation.optional(),
})
export const group = z.object({
  ...identified, title: required, aspectIds: ids, criterionIds: ids,
  type: z.enum(['afi', 'strength', 'mixed']), status: z.enum(['emerging', 'reviewed']),
  position: z.object({ x: z.number(), y: z.number() }), review: validation.optional(),
})
export const finding = z.object({
  ...identified, groupIds: ids, type: findingType, title: required, statement: z.string().default(''),
  aspectIds: ids, contraryAspectIds: ids, status: z.enum(['candidate', 'inReview', 'approved', 'archived']),
  significance: z.string().default(''), limitations: z.string().default(''), contributingFactors: ids,
  needsReview: z.boolean().default(false),
  reviewHistory: z.array(validation.extend({
    action: z.enum(['submit', 'return', 'approve', 'archive']), sufficient: z.boolean().optional(),
  })).default([]),
})
export const criterion = z.object({
  ...identified, domain: required, objective: required, expectedBehaviours: z.array(required).min(1),
  source: required, version: z.union([required, z.number().int().positive()]).default(1),
})
export const auditEntry = z.object({ id: required, at: timestamp, actor: required, action: required, target: required })
const boardSnapshot = z.object({ groups: z.array(group), findings: z.array(finding), label: required, guard: z.number().int().optional(), rejectedSuggestions: ids })
export const workspace = z.object({
  schemaVersion: z.literal(2), evaluation: z.object({ id: required, plant: required, fictional: z.literal(true) }),
  observations: z.array(observation), aspects: z.array(aspect), groups: z.array(group),
  findings: z.array(finding), criteria: z.array(criterion), audit: z.array(auditEntry).default([]),
  rejectedSuggestions: ids, undo: z.array(boardSnapshot).default([]), writeVersion: z.number().int().nonnegative().default(0),
})
export type Workspace = z.infer<typeof workspace>
export type Observation = z.infer<typeof observation>
export type Aspect = z.infer<typeof aspect>
export type Group = z.infer<typeof group>
export type Finding = z.infer<typeof finding>
export type Criterion = z.infer<typeof criterion>
export type Polarity = z.infer<typeof polarity>

export const now = () => new Date().toISOString()
export const label = (record: { id: string; displayId?: string }) => record.displayId ?? record.id
export const unique = <T,>(items: T[]) => [...new Set(items)]
export const requireThat: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new Error(message)
}
export function nextRecord(prefix: string, records: { id: string; displayId?: string }[]) {
  const highest = Math.max(0, ...records.map(record => Number(label(record).match(new RegExp('^' + prefix + '-(\\d+)$'))?.[1] ?? 0)))
  return { id: crypto.randomUUID(), displayId: prefix + '-' + String(highest + 1).padStart(3, '0'), createdAt: now(), updatedAt: now() }
}

export function assertIntegrity(data: Workspace) {
  const allIds = new Set<string>()
  for (const records of [data.observations, data.aspects, data.groups, data.findings, data.criteria, data.audit]) {
    const displayIds = new Set<string>()
    for (const record of records) {
      requireThat(!allIds.has(record.id), 'Duplicate ID ' + record.id)
      allIds.add(record.id)
      const display = label(record)
      requireThat(!displayIds.has(display), 'Duplicate display ID ' + display)
      displayIds.add(display)
    }
  }
  const sources = new Map(data.observations.map(item => [item.id, item]))
  const aspects = new Set(data.aspects.map(item => item.id))
  const groups = new Set(data.groups.map(item => item.id))
  const criteria = new Set(data.criteria.map(item => item.id))
  function links(values: string[], lookup: Set<string>) {
    requireThat(unique(values).length === values.length, 'Duplicate relationship')
    for (const id of values) requireThat(lookup.has(id), 'Dangling relationship ' + id)
  }
  for (const item of data.observations) {
    if (item.expectedStandard !== 'unknown') links([item.expectedStandard], criteria)
  }
  for (const item of data.aspects) {
    const source = sources.get(item.observationId)
    requireThat(source, 'Missing observation ' + item.observationId)
    links(item.criterionIds, criteria)
    if (item.status === 'validated') {
      requireThat(source.status === 'validated' && item.sourceRevision === source.revision && source.facts.includes(item.excerpt),
        'Validated evidence has an invalid source ' + item.id)
    }
  }
  for (const item of data.groups) {
    links(item.aspectIds, aspects)
    links(item.criterionIds, criteria)
  }
  for (const item of data.findings) {
    links(item.groupIds, groups)
    links([...item.aspectIds, ...item.contraryAspectIds], aspects)
    if (item.status === 'approved') {
      const review = item.reviewHistory.at(-1)
      requireThat(review?.action === 'approve' && review.sufficient && !approvalIssues(data, item, review.reviewer, review.rationale, true).length,
        'Invalid approval for ' + item.id)
    }
  }
}

export function parseWorkspace(input: unknown): Workspace {
  const version = z.object({ schemaVersion: z.number() }).parse(input).schemaVersion
  const migrated = version === 1 ? { ...(input as object), schemaVersion: 2 } : input
  const data = workspace.parse(migrated)
  assertIntegrity(data)
  return data
}

export function seed(): Workspace {
  const demonstration = { reviewer: 'Fictional demonstration', rationale: 'Seeded validation for the training dataset.', at: '2026-05-07T00:00:00.000Z', fictional: true }
  return parseWorkspace({
    ...fixture, criteria: library.criteria.map(item => ({ ...item, version: library.version })),
    observations: fixture.observations.map(item => ({ ...item, validation: item.status === 'validated' ? demonstration : undefined })),
    aspects: fixture.aspects.map(item => ({ ...item, validation: item.status === 'validated' ? demonstration : undefined })),
  })
}

export function evidenceCounts(data: Workspace, aspectIds: string[]) {
  const evidence = data.aspects.filter(item => aspectIds.includes(item.id) && item.status !== 'archived')
  const sources = data.observations.filter(item => evidence.some(aspect => aspect.observationId === item.id))
  return { aspects: evidence.length, observations: sources.length, events: unique(sources.map(item => item.eventId)).length, functions: unique(sources.map(item => item.function)) }
}
export function unassigned(data: Workspace) {
  const assigned = new Set(data.groups.flatMap(item => item.aspectIds))
  return data.aspects.filter(item => item.status !== 'archived' && !assigned.has(item.id))
}

export function approvalIssues(data: Workspace, item: Finding, reviewer: string, rationale: string, sufficient: boolean) {
  const issues: string[] = []
  if (![item.statement, item.significance, item.limitations].every(value => value.trim())) issues.push('Complete the statement, significance and limitations.')
  if (!reviewer.trim() || !rationale.trim()) issues.push('Enter a reviewer and rationale.')
  if (!sufficient) issues.push('Confirm evidence sufficiency.')
  if (item.needsReview) issues.push('Reconcile the flagged evidence and save the finding details.')
  const evidence = item.aspectIds.map(id => data.aspects.find(aspect => aspect.id === id))
  if (!evidence.length || evidence.some(aspect => aspect?.status !== 'validated')) issues.push('Supporting evidence must be present and validated.')
  const expectedPolarity = item.type === 'strength' ? 'positive' : 'gap'
  if (!evidence.some(aspect => aspect?.polarity === expectedPolarity)) issues.push(item.type === 'strength' ? 'Link evidence of demonstrated beneficial practice.' : 'Link evidence of an observed gap.')
  return issues
}

export function flagFindings(data: Workspace, affected: (item: Finding) => boolean) {
  for (const item of data.findings.filter(affected)) {
    item.needsReview = true
    if (item.status === 'approved') item.status = 'inReview'
    item.updatedAt = now()
  }
}
