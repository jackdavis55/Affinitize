import { describe, expect, it } from 'vitest'
import { approvalIssues, evidenceCounts, nextRecord, observation, parseWorkspace, seed, unassigned } from './domain'
import { changeMembership, mergeGroups, reviseObservation, reviewFinding, reviewObservation, splitGroup, suggest, validateAspect } from './workflows'

describe('canonical seed and counting', () => {
  it('preserves the fixture and the exact Strength source set', () => {
    const data = seed()
    expect(data.observations).toHaveLength(16)
    expect(data.aspects).toHaveLength(17)
    expect(data.aspects.filter(item => item.status === 'validated')).toHaveLength(16)
    expect(unassigned(data).map(item => [item.id, item.status, item.polarity])).toEqual([['OBS-016-A', 'pending', 'uncertain']])
    expect(data.groups).toHaveLength(5)
    expect(data.findings.filter(item => item.type === 'afi' && item.status === 'candidate')).toHaveLength(4)
    const strength = data.findings.filter(item => item.type === 'strength' && item.status === 'candidate')
    expect(strength).toHaveLength(1)
    expect(strength[0].aspectIds).toEqual(['OBS-013-A', 'OBS-014-A', 'OBS-015-A'])
    expect(evidenceCounts(data, strength[0].aspectIds)).toEqual({ aspects: 3, observations: 3, events: 3, functions: ['Operations', 'Maintenance', 'Engineering'] })
    expect(data.findings.every(item => item.reviewHistory.length === 0)).toBe(true)
    expect(data.observations[0].validation?.fictional).toBe(true)
  })
  it('distinguishes memberships, aspects, sources and events', () => {
    const data = seed()
    data.observations[1].eventId = data.observations[0].eventId
    changeMembership(data, 'GRP-HU', ['OBS-001-A'], 'link')
    expect(evidenceCounts(data, ['OBS-001-A', 'OBS-001-A', 'OBS-001-B', 'OBS-002-A'])).toMatchObject({ aspects: 3, observations: 2, events: 1 })
    changeMembership(data, 'GRP-HU', ['OBS-001-A'], 'unlink')
    expect(data.groups[0].aspectIds).toContain('OBS-001-A')
    expect(data.groups[1].aspectIds).not.toContain('OBS-001-A')
    expect(nextRecord('OBS', data.observations).displayId).toBe('OBS-017')
  })
})

describe('source validation and approval', () => {
  it('requires source facts and observation validation before validating an aspect', () => {
    const data = seed()
    const source = data.observations.at(-1)!
    const aspect = data.aspects.find(item => item.observationId === source.id)!
    expect(observation.safeParse({ ...source, facts: ' ' }).success).toBe(false)
    expect(observation.safeParse({ ...source, date: '2026-11-25T18:30' }).success).toBe(true)
    expect(() => reviewObservation(source, 'Reviewer', 'Checked')).toThrow('Submit')
    expect(() => validateAspect(aspect, source, 'Reviewer', 'Checked')).toThrow('source observation')
    source.status = 'submitted'
    reviewObservation(source, 'Reviewer', 'Checked source and expectation')
    expect(() => validateAspect({ ...aspect, excerpt: 'Invented excerpt' }, source, 'Reviewer', 'Checked')).toThrow('exact excerpt')
    validateAspect(aspect, source, 'Reviewer', 'Checked')
    expect(aspect.status).toBe('validated')
  })
  it('rejects pending and stale support and approves with explicit rationale and sufficiency', () => {
    const data = seed()
    const finding = data.findings[0]
    const aspect = data.aspects[0]
    reviewFinding(data, finding, 'submit', 'Reviewer', 'Ready for review', false)
    expect(() => reviewFinding(data, finding, 'approve', 'Reviewer', 'Checked evidence', false)).toThrow('sufficiency')
    for (const status of ['pending', 'stale'] as const) {
      aspect.status = status
      expect(() => reviewFinding(data, finding, 'approve', 'Reviewer', 'Checked evidence', true)).toThrow('validated')
    }
    aspect.status = 'validated'
    finding.aspectIds = [aspect.id]
    reviewFinding(data, finding, 'approve', 'Reviewer', 'One validated aspect supports this bounded statement', true)
    expect(finding.status).toBe('approved')
    expect(() => parseWorkspace(data)).not.toThrow()
    const source = data.observations[0]
    const original = source.facts
    reviseObservation(data, source, { facts: original + ' Further facts were recorded.' }, 'Evaluator')
    expect(source.revisions[0].facts).toBe(original)
    expect(source.revision).toBe(2)
    expect(source.status).toBe('submitted')
    expect(data.aspects.filter(item => item.observationId === source.id).map(item => item.status)).toEqual(['stale', 'stale'])
    expect(finding).toMatchObject({ status: 'inReview', needsReview: true })
    expect(approvalIssues(data, finding, 'Reviewer', 'Checked', true)).toHaveLength(2)
  })
})

describe('board and import rules', () => {
  it('ranks matches deterministically and returns an explanation', () => {
    const data = seed()
    const aspect = unassigned(data)[0]
    const match = suggest(data, aspect)!
    expect(match).toMatchObject({ groupId: 'GRP-WP', shared: ['WP-01'], aligned: false })
    expect(match.matches).toContain('contingency')
    expect(suggest(data, aspect)).toEqual(match)
    data.rejectedSuggestions.push(match.key)
    expect(suggest(data, aspect)?.key).not.toBe(match.key)
    expect(unassigned(data)).toContain(aspect)
  })
  it('merges and splits without losing explicit finding evidence', () => {
    const data = seed()
    const original = data.findings[0].aspectIds.slice()
    mergeGroups(data, 'GRP-WP', 'GRP-HU')
    const source = data.groups.find(item => item.id === 'GRP-HU')!
    expect(source.aspectIds).toHaveLength(6)
    expect(data.findings[0]).toMatchObject({ groupIds: ['GRP-HU'], aspectIds: original, needsReview: true })
    splitGroup(data, source.id, { ...source, id: 'new-group', title: 'Separated theme', aspectIds: [] }, [original[0]])
    expect(data.findings[0].groupIds).toEqual(['GRP-HU', 'new-group'])
    expect(data.findings[0].aspectIds).toEqual(original)
    expect(() => parseWorkspace(data)).not.toThrow()
  })
  it('migrates and round trips, rejecting corrupt relationships and duplicate IDs', () => {
    const data = seed()
    expect(parseWorkspace(JSON.parse(JSON.stringify(data)))).toEqual(data)
    expect(parseWorkspace({ ...data, schemaVersion: 1 }).schemaVersion).toBe(2)
    expect(() => parseWorkspace({ ...data, groups: [...data.groups, data.groups[0]] })).toThrow('Duplicate')
    data.groups[0].aspectIds.push('missing-aspect')
    expect(() => parseWorkspace(data)).toThrow('Dangling')
    expect(() => parseWorkspace({ schemaVersion: 2 })).toThrow()
  })
})
