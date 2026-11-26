import { flagFindings, now, requireThat, unique, type Aspect, type Finding, type Group, type Observation, type Workspace, approvalIssues } from './domain'

export function reviseObservation(data: Workspace, item: Observation, fields: Partial<Observation>, actor: string) {
  requireThat(item.status !== 'archived', 'Archived observations are read-only.')
  const sourceChanged = (['facts', 'expectedStandard', 'date', 'function', 'activity', 'eventId', 'context', 'consequence', 'location', 'observerId'] as const)
    .some(key => fields[key] !== undefined && fields[key] !== item[key])
  if (sourceChanged && (item.validation || item.status === 'validated' || item.revisions.length > 0)) {
    item.revisions.push({ revision: item.revision, facts: item.facts, expectedStandard: item.expectedStandard, at: now(), actor, validation: item.validation })
    item.revision++
    item.status = 'submitted'
    item.validation = undefined
    invalidateSource(data, item.id)
  }
  Object.assign(item, fields, { updatedAt: now() })
}

export function invalidateSource(data: Workspace, sourceId: string) {
  const linked = data.aspects.filter(item => item.observationId === sourceId && item.status !== 'archived')
  for (const item of linked) {
    item.status = 'stale'
    item.updatedAt = now()
  }
  const ids = linked.map(item => item.id)
  flagFindings(data, item => [...item.aspectIds, ...item.contraryAspectIds].some(id => ids.includes(id)))
  for (const group of data.groups.filter(item => item.aspectIds.some(id => ids.includes(id)))) {
    group.status = 'emerging'
    group.updatedAt = now()
  }
}

export function reviewObservation(item: Observation, actor: string, rationale: string) {
  requireThat(item.status === 'submitted', 'Submit the observation before validating.')
  requireThat(actor.trim() && rationale.trim(), 'Enter a reviewer and validation rationale.')
  item.status = 'validated'
  item.validation = { reviewer: actor, rationale, at: now() }
  item.updatedAt = now()
}

export function validateAspect(item: Aspect, source: Observation, actor: string, rationale: string) {
  requireThat(item.status !== 'archived', 'Archived evidence is read-only.')
  requireThat(source.status === 'validated', 'Validate the source observation first.')
  requireThat(source.facts.includes(item.excerpt), 'Use an exact excerpt from the source narrative.')
  requireThat(actor.trim() && rationale.trim(), 'Enter a reviewer and validation rationale.')
  item.status = 'validated'
  item.sourceRevision = source.revision
  item.validation = { reviewer: actor, rationale, at: now() }
  item.updatedAt = now()
}

export function changeMembership(data: Workspace, target: string, ids: string[], mode: 'link' | 'move' | 'unlink', from?: string) {
  const destination = data.groups.find(item => item.id === target)
  requireThat(destination, 'Select an existing group.')
  requireThat(ids.length && ids.every(id => data.aspects.some(item => item.id === id && item.status !== 'archived')), 'Select active evidence.')
  for (const group of data.groups) {
    let next = group.aspectIds
    if (mode === 'unlink' && group.id === target) next = next.filter(id => !ids.includes(id))
    if (mode === 'move' && group.id !== target && (!from || group.id === from)) next = next.filter(id => !ids.includes(id))
    if (mode !== 'unlink' && group.id === target) next = unique([...next, ...ids])
    if (next.length !== group.aspectIds.length) {
      group.aspectIds = next
      group.status = 'emerging'
      group.updatedAt = now()
      flagFindings(data, item => item.groupIds.includes(group.id))
    }
  }
}

export function mergeGroups(data: Workspace, sourceId: string, targetId: string) {
  const source = data.groups.find(item => item.id === sourceId)
  const target = data.groups.find(item => item.id === targetId)
  requireThat(source && target && source !== target, 'Choose two different groups.')
  target.aspectIds = unique([...target.aspectIds, ...source.aspectIds])
  target.criterionIds = unique([...target.criterionIds, ...source.criterionIds])
  if (source.type !== target.type) target.type = 'mixed'
  target.status = 'emerging'
  target.updatedAt = now()
  data.groups = data.groups.filter(item => item.id !== source.id)
  flagFindings(data, item => item.groupIds.some(id => id === source.id || id === target.id))
  for (const item of data.findings) item.groupIds = unique(item.groupIds.map(id => id === source.id ? target.id : id))
}

export function splitGroup(data: Workspace, sourceId: string, target: Group, ids: string[]) {
  const source = data.groups.find(item => item.id === sourceId)
  requireThat(source && ids.length && ids.length < source.aspectIds.length && ids.every(id => source.aspectIds.includes(id)), 'Select some evidence from this group to split.')
  data.groups.push(target)
  changeMembership(data, target.id, ids, 'move', sourceId)
  for (const item of data.findings.filter(item => item.groupIds.includes(sourceId))) {
    if ([...item.aspectIds, ...item.contraryAspectIds].some(id => ids.includes(id))) item.groupIds.push(target.id)
  }
}

const stopWords = new Set(['about', 'after', 'before', 'could', 'have', 'that', 'their', 'them', 'they', 'this', 'were', 'with', 'without', 'would'])
const tokens = (text: string) => unique((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(word => !stopWords.has(word)))

export function suggest(data: Workspace, evidence: Aspect) {
  const words = tokens(evidence.summary + ' ' + evidence.excerpt)
  const existing = data.groups.filter(item => !item.aspectIds.includes(evidence.id)).map(group => {
    const members = data.aspects.filter(item => group.aspectIds.includes(item.id) && item.status !== 'archived')
    const shared = evidence.criterionIds.filter(id => group.criterionIds.includes(id) || members.some(item => item.criterionIds.includes(id)))
    const matches = tokens(group.title + ' ' + members.map(item => item.summary).join(' ')).filter(word => words.includes(word))
    const aligned = evidence.polarity !== 'uncertain' && members.some(item => item.polarity === evidence.polarity)
    return { key: evidence.id + ':' + group.id, groupId: group.id, title: group.title, shared, matches, aligned, score: shared.length * 5 + Math.min(matches.length, 4) + Number(aligned) }
  }).filter(item => (item.shared.length || item.matches.length) && !data.rejectedSuggestions.includes(item.key))
    .sort((a, b) => b.score - a.score || a.groupId.localeCompare(b.groupId))
  if (existing.length) return existing[0]
  const criterion = data.criteria.find(item => evidence.criterionIds.includes(item.id) && !data.rejectedSuggestions.includes(evidence.id + ':new:' + item.id))
  if (criterion) return { key: evidence.id + ':new:' + criterion.id, groupId: '', title: criterion.domain, shared: [criterion.id], matches: [], aligned: false, score: 5 }
}

export function reviewFinding(data: Workspace, item: Finding, action: 'submit' | 'return' | 'approve' | 'archive', reviewer: string, rationale: string, sufficient: boolean) {
  requireThat(item.status !== 'archived', 'Archived findings are read-only.')
  requireThat(reviewer.trim() && rationale.trim(), 'Enter a reviewer and rationale.')
  requireThat(action !== 'submit' || item.status === 'candidate', 'Only candidates can enter review.')
  requireThat(!['approve', 'return'].includes(action) || item.status === 'inReview', 'Submit the candidate for review first.')
  if (action === 'approve') {
    const issues = approvalIssues(data, item, reviewer, rationale, sufficient)
    requireThat(!issues.length, issues.join(' '))
  }
  const status = { submit: 'inReview', return: 'candidate', approve: 'approved', archive: 'archived' } as const
  item.status = status[action]
  item.updatedAt = now()
  if (action === 'archive') item.archivedAt = item.updatedAt
  item.reviewHistory.push({ action, reviewer, rationale, sufficient: action === 'approve' ? sufficient : undefined, at: item.updatedAt })
}
