import { useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, Search } from 'lucide-react'
import { flagFindings, label, nextRecord, now, requireThat, unique, type Aspect, type Observation, type Polarity } from './domain'
import { Badge, Empty, Field, PageHeading, readable, useWorkspace, values } from './shared'
import { invalidateSource, reviseObservation, reviewObservation, validateAspect } from './workflows'

const statuses = ['draft', 'submitted', 'validated', 'archived']
const polarities = ['gap', 'positive', 'uncertain'] as const

export function Observations({ id }: { id: string }) {
  const { data, go } = useWorkspace()
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ function: '', date: '', polarity: '', criterion: '', status: '' })
  const item = data.observations.find(item => item.id === id)
  if (id) return id === 'new' || item ? <ObservationEditor key={id} item={item}/> : <Empty>Observation unavailable. <button onClick={() => go('observations')}>All observations</button></Empty>
  const set = (key: keyof typeof filters, value: string) => setFilters(previous => ({ ...previous, [key]: value }))
  const filtered = data.observations.filter(item => {
    const aspects = data.aspects.filter(aspect => aspect.observationId === item.id && aspect.status !== 'archived')
    return [label(item), item.activity, item.facts, item.eventId, item.observerId, item.function].join(' ').toLowerCase().includes(query.toLowerCase()) &&
      (!filters.function || item.function === filters.function) && (!filters.date || item.date.startsWith(filters.date)) &&
      (!filters.polarity || aspects.some(aspect => aspect.polarity === filters.polarity)) &&
      (!filters.criterion || item.expectedStandard === filters.criterion || aspects.some(aspect => aspect.criterionIds.includes(filters.criterion))) &&
      (!filters.status || item.status === filters.status)
  })
  return <>
    <PageHeading title="Observations" description="Capture factual narratives, validate sources and extract evidence."/>
    <section className="panel"><div className="filters">
      <Field label="Search observations"><div className="search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ID, activity or factual narrative"/></div></Field>
      <Field label="Function"><select value={filters.function} onChange={e => set('function', e.target.value)}><option value="">All functions</option>{unique(data.observations.map(item => item.function)).sort().map(item => <option key={item}>{item}</option>)}</select></Field>
      <Field label="Date"><input type="date" value={filters.date} onChange={e => set('date', e.target.value)}/></Field>
      <Field label="Polarity"><select value={filters.polarity} onChange={e => set('polarity', e.target.value)}><option value="">All polarities</option>{polarities.map(item => <option key={item} value={item}>{readable(item)}</option>)}</select></Field>
      <Field label="Criterion"><select value={filters.criterion} onChange={e => set('criterion', e.target.value)}><option value="">All criteria</option>{data.criteria.map(item => <option key={item.id} value={item.id}>{label(item)}</option>)}</select></Field>
      <Field label="Status"><select value={filters.status} onChange={e => set('status', e.target.value)}><option value="">All statuses</option>{statuses.map(item => <option key={item} value={item}>{readable(item)}</option>)}</select></Field>
    </div>
    {filtered.length ? <div className="table-scroll"><table><thead><tr><th>Observation</th><th>Function</th><th>Date</th><th>Event</th><th>Aspects</th><th>Status</th></tr></thead><tbody>{filtered.map(item => <tr key={item.id}><td><a href={'#observations/' + encodeURIComponent(item.id)}>{label(item)}<strong>{item.activity}</strong></a></td><td>{item.function}</td><td>{item.date.slice(0, 10)}</td><td>{item.eventId}</td><td>{data.aspects.filter(aspect => aspect.observationId === item.id && aspect.status !== 'archived').length}</td><td><Badge tone={item.status}>{readable(item.status)}</Badge></td></tr>)}</tbody></table></div> : <Empty>No observations match these filters.</Empty>}
    </section>
  </>
}

const editableDate = (date: string) => date.length === 10 ? date + 'T00:00' : date.slice(0, 16)

function ObservationEditor({ item }: { item?: Observation }) {
  const { data, actor, go, change } = useWorkspace()
  const [editing, setEditing] = useState(!item)
  const [editVersion, setEditVersion] = useState(item?.updatedAt)
  const [facts, setFacts] = useState(item?.facts ?? '')
  const [eventId, setEventId] = useState(item?.eventId ?? '')
  const [reviewer, setReviewer] = useState(actor)
  const [rationale, setRationale] = useState('')
  const [openAspect, setOpenAspect] = useState('')
  const [selectedText, setSelectedText] = useState('')
  const source = useRef<HTMLTextAreaElement>(null)
  const duplicate = data.observations.filter(record => record.id !== item?.id && record.eventId === eventId.trim())
  const aspects = data.aspects.filter(aspect => aspect.observationId === item?.id)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fields = Object.fromEntries(['date', 'observerId', 'function', 'activity', 'location', 'context', 'consequence', 'expectedStandard'].map(key => [key, String(form.get(key) ?? '').trim()])) as Pick<Observation, 'date' | 'observerId' | 'function' | 'activity' | 'location' | 'context' | 'consequence' | 'expectedStandard'>
    if (item?.date && fields.date === editableDate(item.date)) fields.date = item.date
    const submit = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'submit'
    let id = item?.id
    if (await change(item ? 'Edit observation' : submit ? 'Create and submit observation' : 'Create observation', item ? label(item) : fields.activity, workspace => {
      const existing = workspace.observations.find(record => record.id === id)
      const key = eventId.trim() || existing?.eventId || nextRecord('EVT', workspace.observations.map(record => ({ id: record.eventId }))).displayId
      if (existing) {
        requireThat(existing.updatedAt === editVersion, 'This observation changed. Reopen the editor before saving.')
        reviseObservation(workspace, existing, { ...fields, facts, eventId: key }, actor || 'Local evaluator')
        if (submit && existing.status === 'draft') existing.status = 'submitted'
      } else {
        const identity = nextRecord('OBS', workspace.observations)
        id = identity.id
        workspace.observations.push({ ...identity, ...fields, eventId: key, facts, status: submit ? 'submitted' : 'draft', revision: 1, revisions: [], fictional: true })
      }
    })) {
      setEditing(false)
      if (id) go('observations', id)
    }
  }
  return <>
    <button className="back" onClick={() => go('observations')}><ArrowLeft size={16}/> Observations</button>
    <PageHeading title={item ? item.activity : 'New observation'} description={item ? label(item) + ' · ' + item.eventId + ' · Revision ' + item.revision : 'Record what was observed and specify the applicable expectation.'}>
      {item && <Badge tone={item.status}>{readable(item.status)}</Badge>}
    </PageHeading>
    {editing ? <form className="panel padded form-grid" onSubmit={save}>
      <Field label="Date and time"><input type="datetime-local" name="date" required defaultValue={item && editableDate(item.date)}/></Field>
      <Field label="Observer"><input name="observerId" required defaultValue={item?.observerId}/></Field>
      <Field label="Function"><input name="function" required list="functions" defaultValue={item?.function}/><datalist id="functions">{unique(data.observations.map(record => record.function)).map(value => <option key={value} value={value}/>)}</datalist></Field>
      <Field label="Activity"><input name="activity" required defaultValue={item?.activity}/></Field>
      <Field label="General location"><input name="location" defaultValue={item?.location}/></Field>
      <Field label="Event ID"><input list="event-ids" value={eventId} onChange={e => setEventId(e.target.value)} placeholder="Leave blank to generate an ID"/><datalist id="event-ids">{unique(data.observations.map(record => record.eventId)).map(value => <option key={value} value={value}/>)}</datalist>{duplicate.length > 0 && <small className="warning" role="status">This event is already linked to {duplicate.map(label).join(', ')}. Saving links this observation to the same event.</small>}</Field>
      <Field label="Factual narrative" wide><textarea required rows={5} value={facts} onChange={e => setFacts(e.target.value)}/></Field>
      <Field label="Applicable expectation" wide><select name="expectedStandard" defaultValue={item?.expectedStandard ?? 'unknown'}><option value="unknown">Unknown expectation</option>{data.criteria.map(record => <option key={record.id} value={record.id}>{label(record)} · {record.domain}</option>)}</select></Field>
      <Field label="Context (optional)"><textarea name="context" defaultValue={item?.context}/></Field>
      <Field label="Actual consequence (optional)"><textarea name="consequence" defaultValue={item?.consequence}/></Field>
      {item?.status === 'validated' && <p className="wide warning">Changing source details creates a revision and flags related evidence and findings for re-review.</p>}
      <div className="toolbar wide"><button className="primary" type="submit">{!item || item.status === 'draft' ? 'Save draft' : 'Save changes'}</button>{(!item || item.status === 'draft') && <button type="submit" value="submit">Save and submit</button>}<button type="button" onClick={() => item ? setEditing(false) : go('observations')}>Cancel</button></div>
    </form> : item && <>
      <section className="panel padded">
        <div className="section-heading"><h2>Source observation</h2>{item.status !== 'archived' && <button onClick={() => { setEditVersion(item.updatedAt); setFacts(item.facts); setEventId(item.eventId); setEditing(true) }}>Edit observation</button>}</div>
        <dl className="details"><div><dt>Date and time</dt><dd>{item.date.replace('T', ' ')}</dd></div><div><dt>Observer</dt><dd>{item.observerId}</dd></div><div><dt>Function</dt><dd>{item.function}</dd></div><div><dt>Location</dt><dd>{item.location || 'Unspecified'}</dd></div><div><dt>Expectation</dt><dd>{item.expectedStandard === 'unknown' ? 'Unknown expectation' : <a href={'#criteria/' + encodeURIComponent(item.expectedStandard)}>{label(data.criteria.find(criterion => criterion.id === item.expectedStandard)!)}</a>}</dd></div></dl>
        <Field label="Factual narrative"><textarea className="source-text" ref={source} readOnly value={item.facts} rows={4}/></Field>
        {item.context && <p><b>Context</b> · {item.context}</p>}{item.consequence && <p><b>Actual consequence</b> · {item.consequence}</p>}
        {item.validation && <p><b>Validation</b> · {item.validation.reviewer} · {item.validation.at.slice(0, 10)} · {item.validation.rationale}</p>}
        {item.status === 'draft' && <button className="primary" onClick={() => void change('Submit observation', label(item), state => {
          const record = state.observations.find(record => record.id === item.id)!
          requireThat(record.status === 'draft', 'Only drafts can be submitted.')
          Object.assign(record, { status: 'submitted', updatedAt: now() })
        })}>Submit for validation</button>}
        {item.status === 'submitted' && <form className="review-form" onSubmit={event => {
          event.preventDefault()
          void change('Validate observation', label(item), state => {
            const record = state.observations.find(record => record.id === item.id)!
            requireThat(record.updatedAt === item.updatedAt, 'The source changed. Review the latest revision.')
            reviewObservation(record, reviewer, rationale)
          }, false, reviewer)
        }}><h3>Validate source fidelity and expectation applicability</h3><div className="form-grid"><Field label="Observation reviewer"><input required value={reviewer} onChange={e => setReviewer(e.target.value)}/></Field><Field label="Observation validation rationale"><input required value={rationale} onChange={e => setRationale(e.target.value)}/></Field></div><label className="check"><input type="checkbox" required/> I reviewed the source facts and the applicability of the stated expectation.</label><button className="primary">Validate observation</button></form>}
        {item.revisions.length > 0 && <details><summary>Source revision history</summary>{[...item.revisions].reverse().map(revision => <div key={revision.revision}><strong>Revision {revision.revision} · {revision.actor} · {revision.at.slice(0, 10)}</strong><p>{revision.facts}</p><p>Expectation · {revision.expectedStandard}</p></div>)}</details>}
        {item.status !== 'archived' && <button className="danger subtle" onClick={() => {
          if (window.confirm('Archive this observation and flag linked evidence for review?')) void change('Archive observation', label(item), state => {
            const record = state.observations.find(record => record.id === item.id)!
            Object.assign(record, { status: 'archived', archivedAt: now(), updatedAt: now() })
            invalidateSource(state, record.id)
          })
        }}>Archive observation</button>}
      </section>
      <section className="panel padded">
        <div className="section-heading"><div><h2>Evidence aspects</h2><p>Select narrative text above to start an aspect from the exact excerpt.</p></div>{item.status !== 'archived' && <button onClick={() => {
          const el = source.current
          setSelectedText(el ? el.value.slice(el.selectionStart, el.selectionEnd) : '')
          setOpenAspect('new')
        }}><Plus size={16}/> Add aspect</button>}</div>
        {aspects.map(aspect => <div key={aspect.id} className="aspect-detail"><div className="section-heading"><div><strong>{aspect.summary}</strong><p>{label(aspect)} · {aspect.criterionIds.map(id => label(data.criteria.find(item => item.id === id)!)).join(', ')}</p></div><div className="toolbar"><Badge tone={aspect.polarity}>{readable(aspect.polarity)}</Badge><Badge tone={aspect.status}>{readable(aspect.status)}</Badge><button onClick={() => setOpenAspect(openAspect === aspect.id ? '' : aspect.id)}>{openAspect === aspect.id ? 'Close' : 'Inspect'}</button></div></div>
          {openAspect === aspect.id && <AspectEditor key={aspect.updatedAt ?? aspect.id} source={item} item={aspect} close={() => setOpenAspect('')}/>}
        </div>)}
        {!aspects.length && openAspect !== 'new' && <Empty>No evidence aspects extracted.</Empty>}
        {openAspect === 'new' && <AspectEditor source={item} excerpt={selectedText} close={() => setOpenAspect('')}/>}
      </section>
    </>}
  </>
}

function AspectEditor({ source, item, excerpt, close }: { source: Observation; item?: Aspect; excerpt?: string; close: () => void }) {
  const { data, actor, change } = useWorkspace()
  const [criteria, setCriteria] = useState(item?.criterionIds ?? (source.expectedStandard === 'unknown' ? [] : [source.expectedStandard]))
  const locked = source.status === 'archived' || item?.status === 'archived'
  return <form className="form-grid evidence-form" onSubmit={event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const validating = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'validate'
    const reviewer = String(form.get('reviewer') ?? '')
    const rationale = String(form.get('rationale') ?? '')
    if (validating && !form.get('confirmation')) {
      event.currentTarget.querySelector<HTMLInputElement>('[name=confirmation]')?.focus()
      return
    }
    void change(validating ? 'Validate aspect' : item ? 'Edit aspect' : 'Create aspect', item ? label(item) : label(source), state => {
      const observation = state.observations.find(record => record.id === source.id)!
      requireThat(observation.updatedAt === source.updatedAt && observation.status !== 'archived', 'The source changed. Reopen the aspect editor.')
      const fields = { excerpt: String(form.get('excerpt')), summary: String(form.get('summary')).trim(), polarity: String(form.get('polarity')) as Polarity, criterionIds: criteria, updatedAt: now() }
      requireThat(observation.facts.includes(fields.excerpt), 'Use an exact excerpt from the source narrative.')
      const existing = state.aspects.find(record => record.id === item?.id)
      requireThat(!existing || (existing.updatedAt === item?.updatedAt && existing.status !== 'archived'), 'The aspect changed. Reopen the editor.')
      const record: Aspect = existing ?? { ...nextRecord('ASP', state.aspects), ...fields, observationId: source.id, sourceRevision: observation.revision, status: 'pending' }
      const revised = existing && (existing.excerpt !== fields.excerpt || existing.summary !== fields.summary || existing.polarity !== fields.polarity || [...existing.criterionIds].sort().join() !== [...criteria].sort().join())
      Object.assign(record, fields)
      if (!existing) state.aspects.push(record)
      if (revised) {
        record.status = 'pending'
        record.validation = undefined
        flagFindings(state, finding => [...finding.aspectIds, ...finding.contraryAspectIds].includes(record.id))
        for (const group of state.groups.filter(group => group.aspectIds.includes(record.id))) group.status = 'emerging'
      }
      if (validating) validateAspect(record, observation, reviewer, rationale)
    }, false, validating ? reviewer : actor).then(success => { if (success) close() })
  }}>
    <Field label="Exact source excerpt" wide><textarea name="excerpt" required readOnly={locked} defaultValue={item?.excerpt ?? excerpt}/></Field>
    <Field label="Aspect summary" wide><input name="summary" required readOnly={locked} defaultValue={item?.summary}/></Field>
    <Field label="Aspect polarity"><select name="polarity" disabled={locked} defaultValue={item?.polarity ?? 'uncertain'}>{polarities.map(value => <option key={value} value={value}>{readable(value)}</option>)}</select></Field>
    <Field label="Aspect criteria"><select multiple disabled={locked} value={criteria} onChange={e => setCriteria(values(e.target))}>{data.criteria.map(item => <option key={item.id} value={item.id}>{label(item)} · {item.domain}</option>)}</select></Field>
    {item?.validation && <p className="wide">{item.validation.reviewer} · {item.validation.at.slice(0, 10)} · {item.validation.rationale}</p>}
    {!locked && source.status === 'validated' && <><Field label="Aspect reviewer"><input name="reviewer" defaultValue={actor}/></Field><Field label="Aspect validation rationale"><input name="rationale"/></Field><label className="check wide"><input type="checkbox" name="confirmation"/> I verified the excerpt and expectation against the source.</label></>}
    <div className="toolbar wide">
      {!locked && <><button className="primary" type="submit">Save aspect</button>{source.status === 'validated' && <button type="submit" value="validate">Save and validate aspect</button>}</>}
      {item && !locked && <button type="button" className="danger" onClick={() => {
        if (window.confirm('Archive this aspect? Linked findings will require review.')) void change('Archive aspect', label(item), state => {
          const record = state.aspects.find(record => record.id === item.id)!
          Object.assign(record, { status: 'archived', archivedAt: now(), updatedAt: now() })
          flagFindings(state, finding => [...finding.aspectIds, ...finding.contraryAspectIds].includes(record.id))
          for (const group of state.groups.filter(group => group.aspectIds.includes(record.id))) group.status = 'emerging'
        }).then(success => { if (success) close() })
      }}>Archive aspect</button>}
      <button type="button" onClick={close}>Close editor</button>
    </div>
  </form>
}
