import { useState } from 'react'
import { ArrowDownToLine, ArrowLeft, Plus, Search } from 'lucide-react'
import { evidenceCounts, label, nextRecord, now, requireThat, type Finding } from './domain'
import { Badge, Empty, Field, PageHeading, download, readable, useWorkspace, values } from './shared'
import { reviewFinding } from './workflows'

export function Criteria({ id }: { id: string }) {
  const { data, go, change } = useWorkspace()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const criterion = data.criteria.find(item => item.id === id)
  const list = data.criteria.filter(item => [label(item), item.domain, item.objective, ...item.expectedBehaviours, item.source].join(' ').toLowerCase().includes(query.toLowerCase()))
  return <>
    <PageHeading title="Criteria library" description="Search illustrative objectives and expected behaviours, and inspect their links to evidence.">
      <button className="primary" onClick={() => setCreating(true)}><Plus size={16}/> Add custom criterion</button>
    </PageHeading>
    <div className="callout">Illustrative and independently authored criteria. Official WANO criteria are not included.</div>
    {creating && <form className="panel padded form-grid" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const get = (key: string) => String(form.get(key)).trim()
      let id = ''
      void change('Create criterion', get('domain'), state => {
        const identity = nextRecord('CRT', state.criteria)
        id = identity.id
        state.criteria.push({ ...identity, domain: get('domain'), objective: get('objective'), expectedBehaviours: get('behaviours').split('\n').map(value => value.trim()).filter(Boolean), source: get('source'), version: get('version') })
      }).then(success => { if (success) { setCreating(false); go('criteria', id) } })
    }}><h2 className="wide">Custom criterion</h2><Field label="Domain"><input name="domain" required/></Field><Field label="Version"><input name="version" required/></Field><Field label="Objective" wide><textarea name="objective" required/></Field><Field label="Expected behaviours (one per line)" wide><textarea name="behaviours" required/></Field><Field label="Source" wide><input name="source" required/></Field><div className="toolbar wide"><button className="primary">Save criterion</button><button type="button" onClick={() => setCreating(false)}>Cancel</button></div></form>}
    <div className="library-grid">
      <section className="panel padded"><Field label="Search criteria"><div className="search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Domain, objective or expected behaviour"/></div></Field>
        {list.map(item => <button key={item.id} aria-pressed={item.id === id} className="summary-row row-button" onClick={() => go('criteria', item.id)}><div><small>{label(item)} · v{item.version}</small><strong>{item.domain}</strong><p>{item.objective}</p></div></button>)}
        {!list.length && <Empty>No criteria match the search.</Empty>}
      </section>
      <section className="panel padded">{criterion ? <>
        <div className="section-heading"><h2>{criterion.domain}</h2><Badge>{label(criterion)} · v{criterion.version}</Badge></div><p>{criterion.objective}</p>
        <h3>Expected behaviours</h3><ul>{criterion.expectedBehaviours.map((text, index) => <li key={index}>{text}</li>)}</ul><h3>Source</h3><p>{criterion.source}</p>
        <h3>Linked evidence</h3><EvidenceLinks ids={data.aspects.filter(item => item.criterionIds.includes(criterion.id)).map(item => item.id)}/>
        <h3>Observations citing this expectation</h3>{data.observations.filter(item => item.expectedStandard === id).map(item => <div key={item.id} className="link-row"><a href={'#observations/' + encodeURIComponent(item.id)}>{label(item)} · {item.activity}</a></div>)}
      </> : <Empty>Select a criterion to see its source and linked evidence.</Empty>}</section>
    </div>
  </>
}

export function Findings({ id }: { id: string }) {
  const { data, go } = useWorkspace()
  const record = data.findings.find(item => item.id === id)
  if (record) return <FindingDetail key={id} item={record}/>
  const type = id === 'strength' ? 'strength' : 'afi'
  const findings = data.findings.filter(item => item.type === type)
  return <>
    <PageHeading title="Findings" description="Develop and review candidate Areas for Improvement and Strengths.">
      <button onClick={() => go('board')}>Open affinity board</button>
    </PageHeading>
    <div className="segments" aria-label="Finding type"><button aria-pressed={type === 'afi'} onClick={() => go('findings')}>AFIs <Badge>{data.findings.filter(item => item.type === 'afi').length}</Badge></button><button aria-pressed={type === 'strength'} onClick={() => go('findings', 'strength')}>Strengths <Badge>{data.findings.filter(item => item.type === 'strength').length}</Badge></button></div>
    <section className="panel">{findings.map(item => <button className="summary-row row-button" key={item.id} onClick={() => go('findings', item.id)}><div><small>{label(item)}</small><strong>{item.title}</strong><p>{item.statement || 'Statement awaiting evaluator input.'}</p></div><div className="toolbar">{item.needsReview && <Badge tone="warning">Re-review required</Badge>}<Badge tone={item.status}>{readable(item.status)}</Badge></div></button>)}{!findings.length && <Empty>No findings of this type. Promote a reviewed group from the affinity board.</Empty>}</section>
  </>
}

function EvidenceLinks({ ids }: { ids: string[] }) {
  const { data } = useWorkspace()
  return ids.length ? <div>{ids.map(id => {
    const item = data.aspects.find(item => item.id === id)!
    const source = data.observations.find(record => record.id === item.observationId)!
    return <div className="linked-evidence" key={id}><div className="section-heading"><a href={'#observations/' + encodeURIComponent(source.id)}>{label(item)} · {label(source)}</a><Badge tone={item.status}>{readable(item.status)}</Badge></div><strong>{item.summary}</strong><small>{source.eventId} · {source.function} · {readable(item.polarity)}</small><blockquote>{item.excerpt}</blockquote></div>
  })}</div> : <Empty>No evidence linked.</Empty>
}

function FindingDetail({ item }: { item: Finding }) {
  const { data, actor, change, go } = useWorkspace()
  const [editing, setEditing] = useState(false)
  const [editVersion, setEditVersion] = useState(item.updatedAt)
  const [statement, setStatement] = useState(item.statement)
  const [support, setSupport] = useState(item.aspectIds)
  const [contrary, setContrary] = useState(item.contraryAspectIds)
  const [groups, setGroups] = useState(item.groupIds)
  const [reviewer, setReviewer] = useState(actor)
  const [rationale, setRationale] = useState('')
  const [sufficient, setSufficient] = useState(false)
  const counts = evidenceCounts(data, item.aspectIds)
  const editable = item.status !== 'archived'
  function exportFinding(format: 'json' | 'md') {
    const aspects = data.aspects.filter(aspect => [...item.aspectIds, ...item.contraryAspectIds].includes(aspect.id))
    const observations = data.observations.filter(source => aspects.some(aspect => aspect.observationId === source.id))
    const blocks = (ids: string[]) => ids.map(id => {
      const aspect = aspects.find(item => item.id === id)!
      const source = observations.find(item => item.id === aspect.observationId)!
      return '- **' + label(aspect) + '** · ' + label(source) + ' · ' + source.eventId + ' · ' + source.function + ' · ' + readable(aspect.status) + '\n  - Excerpt: ' + aspect.excerpt.replaceAll('\n', ' ') + '\n  - Source facts: ' + source.facts.replaceAll('\n', ' ')
    }).join('\n') || 'None'
    const factors = item.contributingFactors.map(value => '- ' + value).join('\n') || 'None'
    const history = item.reviewHistory.map(review => '- ' + review.at + ' · ' + review.reviewer + ' · ' + readable(review.action) + ' · ' + review.rationale).join('\n') || 'No reviews recorded.'
    const markdown = ['# ' + label(item) + ' · ' + item.title, readable(item.type) + ' · ' + readable(item.status) + ' · Fictional training workspace' + (item.needsReview ? ' · Re-review required' : ''), '## Statement\n\n' + item.statement, '## Significance\n\n' + item.significance, '## Limitations\n\n' + item.limitations, '## Supporting evidence\n\n' + blocks(item.aspectIds), '## Contrary evidence\n\n' + blocks(item.contraryAspectIds), '## Contributing factor hypotheses\n\n' + factors, '## Review history\n\n' + history].join('\n\n')
    void change('Export finding', label(item), () => {}).then(success => {
      if (success) download(label(item) + '.' + format, format === 'md' ? markdown : JSON.stringify({ finding: item, aspects, observations, groups: data.groups.filter(group => item.groupIds.includes(group.id)), fictional: true }, null, 2), format === 'md' ? 'text/markdown' : undefined)
    })
  }
  return <>
    <button className="back" onClick={() => go('findings', item.type === 'strength' ? 'strength' : undefined)}><ArrowLeft size={16}/> Findings</button>
    <PageHeading title={item.title} description={label(item) + ' · ' + readable(item.type) + ' · ' + counts.observations + ' source observations · ' + counts.events + ' distinct events'}>
      <div className="toolbar"><Badge tone={item.status}>{readable(item.status)}</Badge>{item.needsReview && <Badge tone="warning">Re-review required</Badge>}</div>
    </PageHeading>
    <div className="toolbar export-bar"><button onClick={() => exportFinding('md')}><ArrowDownToLine size={15}/> Export Markdown</button><button onClick={() => exportFinding('json')}><ArrowDownToLine size={15}/> Export finding JSON</button></div>
    <div className="library-grid finding-grid">
      <div className="stack">
        <section className="panel padded">
          <div className="section-heading"><h2>Finding details</h2>{editable && !editing && <button onClick={() => { setEditVersion(item.updatedAt); setStatement(item.statement); setSupport(item.aspectIds); setContrary(item.contraryAspectIds); setGroups(item.groupIds); setEditing(true) }}>Edit finding</button>}</div>
          {editing ? <form className="stack" onSubmit={event => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const text = (name: string) => String(form.get(name)).trim()
            void change('Edit finding', label(item), state => {
              const finding = state.findings.find(record => record.id === item.id)!
              requireThat(finding.updatedAt === editVersion && finding.status !== 'archived', 'The finding changed. Reopen the editor.')
              Object.assign(finding, { title: text('title'), statement: statement.trim(), significance: text('significance'), limitations: text('limitations'), contributingFactors: text('factors').split('\n').map(value => value.trim()).filter(Boolean), groupIds: groups, aspectIds: support, contraryAspectIds: contrary, needsReview: finding.needsReview && !form.get('reconciled'), updatedAt: now() })
              if (finding.status === 'approved') finding.status = 'inReview'
            }).then(success => { if (success) setEditing(false) })
          }}>
            <Field label="Finding title"><input required name="title" defaultValue={item.title}/></Field>
            <Field label="Statement"><textarea rows={4} value={statement} onChange={event => setStatement(event.target.value)}/></Field>
            <p className="muted">{item.type === 'afi' ? 'Describe the observed gap relative to the expectation and its actual or potential significance.' : 'Describe the demonstrated beneficial practice, its results and the scope in which it was observed.'}</p>
            <button type="button" onClick={() => {
              const titles = data.groups.filter(item => groups.includes(item.id)).map(item => item.title)
              const summaries = data.aspects.filter(item => support.includes(item.id)).map(item => '• ' + item.summary)
              setStatement([titles.join(' / ') || item.title, 'Observed evidence', ...summaries].join('\n'))
            }}>Use evidence summaries as draft</button>
            <Field label="Significance"><textarea name="significance" defaultValue={item.significance}/></Field>
            <Field label="Limitations"><textarea name="limitations" defaultValue={item.limitations}/></Field>
            <Field label="Contributing factor hypotheses (one per line)"><textarea name="factors" defaultValue={item.contributingFactors.join('\n')}/></Field>
            <Field label="Related groups"><select multiple value={groups} onChange={event => setGroups(values(event.target))}>{data.groups.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field>
            <Field label="Supporting aspects"><select multiple value={support} onChange={event => setSupport(values(event.target))}>{data.aspects.map(item => <option key={item.id} value={item.id} disabled={contrary.includes(item.id)}>{label(item)} · {item.summary} · {readable(item.status)}</option>)}</select></Field>
            <Field label="Contrary aspects"><select multiple value={contrary} onChange={event => setContrary(values(event.target))}>{data.aspects.map(item => <option key={item.id} value={item.id} disabled={support.includes(item.id)}>{label(item)} · {item.summary} · {readable(item.status)}</option>)}</select></Field>
            {item.needsReview && <label className="check"><input name="reconciled" type="checkbox"/> I reconciled the changed evidence and group links.</label>}
            <div className="toolbar"><button className="primary">Save finding</button><button type="button" onClick={() => setEditing(false)}>Cancel</button></div>
          </form> : <><h3>Statement</h3><p className="preserve">{item.statement || 'Awaiting evaluator input.'}</p><h3>Significance</h3><p>{item.significance || 'Awaiting evaluator input.'}</p><h3>Limitations</h3><p>{item.limitations || 'Awaiting evaluator input.'}</p><h3>Contributing factor hypotheses</h3>{item.contributingFactors.length ? <ul>{item.contributingFactors.map((text, index) => <li key={index}>{text}</li>)}</ul> : <p>None recorded.</p>}<h3>Related groups</h3><p>{data.groups.filter(group => item.groupIds.includes(group.id)).map(group => group.title).join(', ') || 'None linked.'}</p></>}
        </section>
        <section className="panel padded"><h2>Supporting evidence</h2><p>{counts.aspects} aspects · {counts.observations} observations · {counts.events} events · {counts.functions.length} functions</p><EvidenceLinks ids={item.aspectIds}/><h2>Contrary evidence</h2><EvidenceLinks ids={item.contraryAspectIds}/></section>
      </div>
      <div className="stack">
        {editable && <section className="panel padded"><h2>Review controls</h2><p>Use evaluator judgement to confirm significance, scope and evidence sufficiency.</p>
          <form className="stack" onSubmit={event => {
            event.preventDefault()
            const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') as 'submit' | 'return' | 'approve' | 'archive' | undefined
            if (!action || (action === 'archive' && !window.confirm('Archive this finding?'))) return
            void change(readable(action) + ' finding', label(item), state => {
              const finding = state.findings.find(record => record.id === item.id)!
              requireThat(finding.updatedAt === item.updatedAt, 'The finding changed. Review the latest version.')
              reviewFinding(state, finding, action, reviewer, rationale, sufficient)
            }, false, reviewer).then(success => { if (success) { setRationale(current => current === rationale ? '' : current); if (action !== 'submit') setSufficient(false) } })
          }}><Field label="Finding reviewer"><input required value={reviewer} onChange={event => setReviewer(event.target.value)}/></Field><Field label="Finding review rationale"><textarea required value={rationale} onChange={event => setRationale(event.target.value)}/></Field>
            {item.status === 'inReview' && <label className="check"><input type="checkbox" checked={sufficient} onChange={event => setSufficient(event.target.checked)}/> I confirm the evidence is sufficient for this finding.</label>}
            <div className="toolbar">{item.status === 'candidate' && <button value="submit" className="primary" disabled={editing}>Submit for review</button>}
            {item.status === 'inReview' && <><button value="approve" className="primary" disabled={editing}>Approve finding</button><button value="return" disabled={editing}>Return to candidate</button></>}
            <button value="archive" className="danger" disabled={editing}>Archive finding</button></div>
          </form>
        </section>}
        <section className="panel padded"><h2>Review history</h2>{item.reviewHistory.length ? [...item.reviewHistory].reverse().map((review, index) => <div key={index} className="linked-evidence"><strong>{readable(review.action)} · {review.reviewer}</strong><small>{new Date(review.at).toLocaleString()}</small><p>{review.rationale}</p>{review.sufficient && <Badge tone="validated">Sufficiency confirmed</Badge>}</div>) : <Empty>No reviews recorded.</Empty>}</section>
      </div>
    </div>
  </>
}
