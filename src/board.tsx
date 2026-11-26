import { useEffect, useMemo, useState, type DragEvent } from 'react'
import { Background, Controls, ReactFlow, useNodesState, type Node, type NodeProps } from '@xyflow/react'
import { ArrowUpRight, Layers, Plus, RotateCcw, Sparkles } from 'lucide-react'
import { evidenceCounts, flagFindings, label, nextRecord, now, requireThat, unique, unassigned, type Aspect, type Group, type Workspace } from './domain'
import { Badge, Empty, Field, PageHeading, readable, useWorkspace, values } from './shared'
import { changeMembership, mergeGroups, splitGroup, suggest } from './workflows'
import { repository } from './repository'
import '@xyflow/react/dist/style.css'

type Transfer = { ids: string[]; from?: string }
type GroupNode = Node<{
  group: Group
  evidence: Aspect[]
  count: ReturnType<typeof evidenceCounts>
  selected: Set<string>
  inspect: (id: string, from?: string) => void
  check: (id: string) => void
  onDrop: (event: DragEvent, groupId: string) => void
  inspectGroup: (id: string) => void
}, 'affinity'>
const mime = 'application/x-affinitize-evidence'

function Card({ item, selected, inspect, check, from }: { item: Aspect; selected: boolean; inspect: () => void; check: () => void; from?: string }) {
  return <div className={'evidence-card nodrag nopan ' + item.polarity} draggable onDragStart={event => {
    event.dataTransfer.effectAllowed = 'copyMove'
    event.dataTransfer.setData(mime, JSON.stringify({ ids: [item.id], from }))
  }}>
    <div className="card-meta"><span>{label(item)}</span><input type="checkbox" checked={selected} aria-label={'Select ' + label(item)} onChange={check}/></div>
    <button className="card-title" onClick={inspect}>{item.summary}</button>
    <div className="card-badges"><Badge tone={item.polarity}>{readable(item.polarity)}</Badge><span>{readable(item.status)}</span></div>
  </div>
}
function AffinityNode({ data }: NodeProps<GroupNode>) {
  const { group, evidence, count, selected, inspect, check, onDrop, inspectGroup } = data
  const mixed = evidence.some(item => item.polarity === 'gap') && evidence.some(item => item.polarity === 'positive')
  return <section className={'affinity-node ' + group.type} aria-label={group.title}
    onDragOver={event => { if (event.dataTransfer.types.includes(mime)) event.preventDefault() }}
    onDrop={event => onDrop(event, group.id)}>
    <div className="node-heading"><span><Layers size={16}/> {readable(group.type)}</span><button className="icon-button nodrag nopan" aria-label={'Inspect ' + group.title} onClick={() => inspectGroup(group.id)}><ArrowUpRight size={16}/></button></div>
    <h3>{group.title}</h3>
    <div className="node-count">{count.aspects} aspects · {count.observations} observations · {count.events} events</div>
    {mixed && <Badge tone="warning">Mixed evidence</Badge>}
    <div className="node-cards nowheel">{evidence.map(item => <Card key={item.id} item={item} selected={selected.has(item.id)} check={() => check(item.id)} inspect={() => inspect(item.id, group.id)} from={group.id}/>)}{!evidence.length && <p>Drop or link evidence here.</p>}</div>
  </section>
}
const nodeTypes = { affinity: AffinityNode }
const fit = { maxZoom: 1, padding: 0.12 }

function newGroup(data: Workspace, title: string, type: Group['type'], criterionIds: string[] = [], position?: Group['position']): Group {
  const rightEdge = Math.max(-370, ...data.groups.map(item => item.position.x))
  return { ...nextRecord('GRP', data.groups), title: title.trim(), type, criterionIds, aspectIds: [], position: position ?? { x: rightEdge + 370, y: 0 }, status: 'emerging' }
}

export function Board() {
  const { data, actor, change, perform } = useWorkspace()
  const [selection, select] = useState<{ id: string; from?: string; kind: 'evidence' | 'group' }>()
  const [selected, setSelected] = useState(new Set<string>())
  const [creating, setCreating] = useState(false)
  const [destination, setDestination] = useState('')
  const [nodes, setNodes, onNodesChange] = useNodesState<GroupNode>([])
  const tray = unassigned(data)
  const check = (id: string) => setSelected(current => {
    const next = new Set(current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const inspect = (id: string, from?: string) => { select({ id, from, kind: 'evidence' }); setCreating(false) }
  const inspectGroup = (id: string) => { select({ id, kind: 'group' }); setCreating(false) }
  const drop = (event: DragEvent, id: string) => {
    if (!event.dataTransfer.types.includes(mime)) return
    event.preventDefault()
    event.stopPropagation()
    const transfer: Transfer = JSON.parse(event.dataTransfer.getData(mime))
    if (transfer.from === id) return
    const mode = transfer.from && !event.ctrlKey && !event.metaKey ? 'move' : 'link'
    void change(mode === 'move' ? 'Move evidence' : 'Link evidence', id, state => changeMembership(state, id, transfer.ids, mode, transfer.from), true)
  }
  const projected = useMemo(() => data.groups.map(group => ({
    id: group.id, type: 'affinity' as const, position: group.position, ariaLabel: group.title, dragHandle: '.node-heading',
    data: { group, evidence: data.aspects.filter(item => group.aspectIds.includes(item.id) && item.status !== 'archived'),
      count: evidenceCounts(data, group.aspectIds), selected, inspect, check, onDrop: drop, inspectGroup },
  })), [data, selected, change])
  useEffect(() => { setNodes(projected) }, [projected, setNodes])
  const aspect = data.aspects.find(item => selection?.kind === 'evidence' && item.id === selection.id)
  const group = data.groups.find(item => selection?.kind === 'group' && item.id === selection.id)
  const selectedIds = data.aspects.filter(item => selected.has(item.id) && item.status !== 'archived').map(item => item.id)
  function assign(mode: 'move' | 'link') {
    if (!destination || !selectedIds.length) return
    void change(mode === 'move' ? 'Move selected evidence' : 'Link selected evidence', destination, state => changeMembership(state, destination, selectedIds, mode), true)
      .then(success => { if (success) setSelected(new Set()) })
  }
  return <>
    <PageHeading title="Affinity board" description="Compare evidence across observations and events. Select a card to inspect its source.">
      <div className="toolbar"><button disabled={!data.undo.length} onClick={() => void perform(() => repository.undo(actor), 'Board change undone.')}><RotateCcw size={15}/> Undo</button><button className="primary" onClick={() => setCreating(true)}><Plus size={16}/> New group</button></div>
    </PageHeading>
    <div className="board-grid">
      <aside className="panel board-tray"
        onDragOver={event => { if (event.dataTransfer.types.includes(mime)) event.preventDefault() }}
        onDrop={event => {
          if (!event.dataTransfer.types.includes(mime)) return
          event.preventDefault()
          const { ids, from }: Transfer = JSON.parse(event.dataTransfer.getData(mime))
          if (from) void change('Unlink evidence', from, state => changeMembership(state, from, ids, 'unlink'), true)
        }}><div className="pane-heading"><h2>Unassigned evidence</h2><Badge>{tray.length}</Badge></div>
        <p className="muted">Drag a card onto a group or select it to use Move and Link.</p>
        {tray.map(item => <Card key={item.id} item={item} selected={selected.has(item.id)} check={() => check(item.id)} inspect={() => inspect(item.id)}/>)}
        {!tray.length && <Empty>All active evidence is assigned.</Empty>}
        {!!selectedIds.length && <div className="bulk"><strong>{selectedIds.length} selected</strong><Field label="Bulk destination"><select value={destination} onChange={event => setDestination(event.target.value)}><option value="">Select group</option>{data.groups.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></Field><div className="toolbar"><button disabled={!destination} onClick={() => assign('link')}>Link selected</button><button disabled={!destination} onClick={() => assign('move')}>Move selected</button><button onClick={() => setSelected(new Set())}>Clear selection</button></div></div>}
        <details className="board-list"><summary>Browse all evidence and groups</summary>
          {data.groups.map(item => <button key={item.id} onClick={() => inspectGroup(item.id)}>{item.title}</button>)}
          {data.aspects.filter(item => item.status !== 'archived').map(item => <div className="browse-item" key={item.id}><input type="checkbox" checked={selected.has(item.id)} onChange={() => check(item.id)} aria-label={'Select ' + label(item) + ' from list'}/><button onClick={() => inspect(item.id)}>{label(item)} · {item.summary}</button></div>)}
        </details>
      </aside>
      <section className="board-canvas" aria-label="Affinity canvas">
        <div className="canvas-caption"><span><span className="dot positive"/> Board</span><span>{data.groups.length} groups · {evidenceCounts(data, data.groups.flatMap(group => group.aspectIds)).aspects} assigned aspects</span></div>
        <div className="flow">
          <ReactFlow<GroupNode> nodes={nodes} nodeTypes={nodeTypes} onNodesChange={onNodesChange} fitView fitViewOptions={fit} minZoom={0.15} maxZoom={2}
            nodeClickDistance={4} nodesConnectable={false} deleteKeyCode={null} disableKeyboardA11y
            onNodeDragStop={(_, node) => {
              const old = data.groups.find(item => item.id === node.id)
              if (!old || (old.position.x === node.position.x && old.position.y === node.position.y)) return
              void change('Move group', label(old), state => {
                const group = state.groups.find(item => item.id === node.id)
                requireThat(group, 'This group no longer exists.')
                Object.assign(group, { position: node.position, updatedAt: now() })
              }, true).then(success => { if (!success) setNodes(projected) })
            }}>
            <Background gap={20} color="#c7d2df"/><Controls showInteractive={false}/>
          </ReactFlow>
          {!data.groups.length && <div className="canvas-empty"><Empty>Create a group to start organising evidence.</Empty></div>}
        </div>
      </section>
      <aside className="panel board-inspector"><div className="pane-heading"><h2>{creating ? 'New group' : group ? 'Group inspector' : 'Evidence inspector'}</h2></div>
        {creating ? <form className="stack" onSubmit={event => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          let id = ''
          void change('Create group', String(form.get('title')), state => {
            const item = newGroup(state, String(form.get('title')), String(form.get('type')) as Group['type'])
            state.groups.push(item)
            id = item.id
          }, true).then(success => { if (success) inspectGroup(id) })
        }}><Field label="Group title"><input name="title" required autoFocus/></Field><Field label="Group type"><select name="type"><option value="afi">AFI</option><option value="strength">Strength</option><option value="mixed">Mixed</option></select></Field><div className="toolbar"><button className="primary">Create group</button><button type="button" onClick={() => setCreating(false)}>Cancel</button></div></form> :
          aspect ? <EvidenceInspector key={aspect.id + (selection?.from ?? '')} item={aspect} from={selection?.from} inspectGroup={inspectGroup}/> :
            group ? <GroupInspector key={group.id + (group.updatedAt ?? '')} item={group} inspect={inspect} inspectGroup={inspectGroup} clear={() => select(undefined)}/> :
              <Empty><Layers size={22}/><p>Select evidence or a group to inspect details and manage links.</p></Empty>}
      </aside>
    </div>
  </>
}

function EvidenceInspector({ item, from, inspectGroup }: { item: Aspect; from?: string; inspectGroup: (id: string) => void }) {
  const { data, change } = useWorkspace()
  const source = data.observations.find(source => source.id === item.observationId)!
  const [target, setTarget] = useState('')
  const groups = data.groups.filter(group => group.aspectIds.includes(item.id))
  const suggestion = suggest(data, item)
  return <div className="stack">
    <div><small>{label(item)}</small><h3>{item.summary}</h3><div className="toolbar"><Badge tone={item.polarity}>{readable(item.polarity)}</Badge><Badge tone={item.status}>{readable(item.status)}</Badge></div></div>
    <blockquote>{item.excerpt}</blockquote>
    <a href={'#observations/' + encodeURIComponent(source.id)}>{label(source)} · Open source <ArrowUpRight size={13}/></a>
    <dl className="details"><div><dt>Event</dt><dd>{source.eventId}</dd></div><div><dt>Function</dt><dd>{source.function}</dd></div></dl>
    <div><h3>Criteria links</h3>{item.criterionIds.length ? item.criterionIds.map(id => {
      const criterion = data.criteria.find(item => item.id === id)!
      return <p key={id}><a href={'#criteria/' + encodeURIComponent(id)}>{label(criterion)} · {criterion.domain}</a></p>
    }) : <p>Unknown expectation.</p>}</div>
    <div><h3>Group memberships</h3>{groups.map(group => <div className="link-row" key={group.id}><button onClick={() => inspectGroup(group.id)}>{group.title}</button><button aria-label={'Unlink from ' + group.title} onClick={() => void change('Unlink evidence', label(item), state => changeMembership(state, group.id, [item.id], 'unlink'), true)}>Unlink</button></div>)}{!groups.length && <p>Unassigned</p>}</div>
    <Field label="Destination group"><select value={target} onChange={event => setTarget(event.target.value)}><option value="">Choose group</option>{data.groups.map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></Field>
    <div className="toolbar"><button disabled={!target} onClick={() => void change('Link evidence', label(item), state => changeMembership(state, target, [item.id], 'link'), true)}>Link to group</button><button disabled={!target} onClick={() => void change('Move evidence', label(item), state => changeMembership(state, target, [item.id], 'move', from), true)}>Move to group</button></div>
    {suggestion && <div className="suggestion"><h3><Sparkles size={15}/> Suggested {suggestion.groupId ? 'group' : 'new group'}</h3><strong>{suggestion.title}</strong>
      {suggestion.shared.length > 0 && <p>Shared criteria · {suggestion.shared.map(id => label(data.criteria.find(item => item.id === id)!)).join(', ')}</p>}
      <p>Matching terms · {suggestion.matches.join(', ') || 'None'}</p><p>{suggestion.aligned ? 'Evidence with the same polarity is present.' : 'Polarity match unavailable.'} Assess coherence before linking.</p>
      <div className="toolbar"><button onClick={() => void change('Accept suggestion and link evidence', label(item), state => {
        let id = suggestion.groupId
        if (!id) {
          const group = newGroup(state, suggestion.title, item.polarity === 'gap' ? 'afi' : item.polarity === 'positive' ? 'strength' : 'mixed', suggestion.shared)
          state.groups.push(group)
          id = group.id
        }
        changeMembership(state, id, [item.id], 'link')
      }, true)}>Accept suggestion</button>
      <button onClick={() => void change('Reject suggestion', label(item), state => { state.rejectedSuggestions = unique([...state.rejectedSuggestions, suggestion.key]) }, true)}>Reject suggestion</button></div>
    </div>}
  </div>
}

function GroupInspector({ item, inspect, clear, inspectGroup }: { item: Group; inspect: (id: string, from?: string) => void; clear: () => void; inspectGroup: (id: string) => void }) {
  const { data, actor, change, go } = useWorkspace()
  const [selected, setSelected] = useState<string[]>([])
  const [merge, setMerge] = useState('')
  const [type, setType] = useState<'afi' | 'strength'>(item.type === 'strength' ? 'strength' : 'afi')
  const [reviewer, setReviewer] = useState(actor)
  const members = data.aspects.filter(aspect => item.aspectIds.includes(aspect.id) && aspect.status !== 'archived')
  const counts = evidenceCounts(data, item.aspectIds)
  const mixed = members.some(item => item.polarity === 'gap') && members.some(item => item.polarity === 'positive')
  return <div className="stack">
    <div><small>{label(item)}</small><h3>{item.title}</h3><Badge tone={item.status}>{readable(item.status)}</Badge> {mixed && <Badge tone="warning">Mixed evidence · review counterexamples</Badge>}</div>
    <div><p>{counts.aspects} aspects · {counts.observations} observations · {counts.events} independent events</p><p>Functions · {counts.functions.join(', ') || 'None'}</p></div>
    <form className="stack" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void change('Edit group', label(item), state => {
        const group = state.groups.find(group => group.id === item.id)!
        const title = String(form.get('title')).trim()
        const type = String(form.get('type')) as Group['type']
        if (group.title !== title || group.type !== type) {
          Object.assign(group, { title, type, status: 'emerging', updatedAt: now() })
          flagFindings(state, finding => finding.groupIds.includes(group.id))
        }
      }, true)
    }}><Field label="Group title"><input name="title" required defaultValue={item.title}/></Field><Field label="Group type"><select name="type" defaultValue={item.type}><option value="afi">AFI</option><option value="strength">Strength</option><option value="mixed">Mixed</option></select></Field><button>Save group details</button></form>
    <form className="stack" onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void change('Move group', label(item), state => {
        const group = state.groups.find(group => group.id === item.id)!
        group.position = { x: Number(form.get('x')), y: Number(form.get('y')) }
        group.updatedAt = now()
      }, true)
    }}><div className="form-grid"><Field label="Group X"><input name="x" type="number" step="any" required defaultValue={item.position.x}/></Field><Field label="Group Y"><input name="y" type="number" step="any" required defaultValue={item.position.y}/></Field></div><button>Save position</button></form>
    <details><summary>Review and promote</summary>
      <form className="stack" onSubmit={event => {
        event.preventDefault()
        const rationale = String(new FormData(event.currentTarget).get('rationale')).trim()
        void change('Review group', label(item), state => {
          requireThat(reviewer.trim() && rationale, 'Enter reviewer and rationale.')
          const group = state.groups.find(group => group.id === item.id)!
          Object.assign(group, { status: 'reviewed', review: { reviewer, rationale, at: now() }, updatedAt: now() })
        }, true, reviewer)
      }}><p>Consider coherence, independent events, breadth, counterexamples, significance and limitations.</p>
        {item.review && <p>{item.review.reviewer} · {item.review.rationale}</p>}
        <Field label="Group reviewer"><input required value={reviewer} onChange={event => setReviewer(event.target.value)}/></Field>
        <Field label="Group review rationale"><textarea name="rationale" required/></Field><button>Mark group reviewed</button>
      </form>
      <div className="stack promotion"><Field label="Candidate type"><select value={type} onChange={event => setType(event.target.value as typeof type)}><option value="afi">AFI</option><option value="strength">Strength</option></select></Field>
        <button className="primary" disabled={item.status !== 'reviewed' || !members.length} onClick={() => {
          let id = ''
          void change('Promote group to candidate', label(item), state => {
            const group = state.groups.find(group => group.id === item.id)
            requireThat(group?.status === 'reviewed', 'Review the group before promotion.')
            const evidence = state.aspects.filter(aspect => group.aspectIds.includes(aspect.id) && aspect.status !== 'archived')
            requireThat(evidence.length, 'Link evidence before promotion.')
            const identity = nextRecord(type === 'afi' ? 'AFI' : 'STR', state.findings)
            const supporting = evidence.filter(item => item.polarity === (type === 'afi' ? 'gap' : 'positive')).map(item => item.id)
            state.findings.push({ ...identity, groupIds: [group.id], type, title: group.title, statement: '', significance: '', limitations: '', contributingFactors: [], aspectIds: supporting, contraryAspectIds: evidence.filter(item => !supporting.includes(item.id)).map(item => item.id), status: 'candidate', reviewHistory: [], needsReview: false })
            id = identity.id
          }, true).then(success => { if (success) go('findings', id) })
        }}>Promote to candidate</button>
      </div>
    </details>
    <details><summary>Merge or split</summary>
      <div className="stack"><Field label="Merge into"><select value={merge} onChange={event => setMerge(event.target.value)}><option value="">Choose group</option>{data.groups.filter(group => group.id !== item.id).map(group => <option key={group.id} value={group.id}>{group.title}</option>)}</select></Field>
      <button disabled={!merge} onClick={() => void change('Merge groups', label(item), state => mergeGroups(state, item.id, merge), true).then(success => { if (success) inspectGroup(merge) })}>Merge groups</button>
      <form className="stack" onSubmit={event => {
        event.preventDefault()
        const title = String(new FormData(event.currentTarget).get('splitTitle'))
        let id = ''
        void change('Split group', label(item), state => {
          const source = state.groups.find(group => group.id === item.id)!
          const target = newGroup(state, title, source.type, source.criterionIds)
          splitGroup(state, item.id, target, selected)
          id = target.id
        }, true).then(success => { if (success) inspectGroup(id) })
      }}>
        <Field label="Evidence to split"><select multiple value={selected} onChange={event => setSelected(values(event.target))}>{members.map(item => <option key={item.id} value={item.id}>{label(item)} · {item.summary}</option>)}</select></Field>
        <Field label="New group title"><input name="splitTitle" required/></Field><button disabled={!selected.length || selected.length >= members.length}>Split group</button>
      </form></div>
    </details>
    <div><h3>Linked evidence</h3>{members.map(aspect => <div className="link-row" key={aspect.id}><button onClick={() => inspect(aspect.id, item.id)}>{label(aspect)} · {aspect.summary}</button><Badge tone={aspect.polarity}>{readable(aspect.polarity)}</Badge></div>)}</div>
    <button className="danger" onClick={() => {
      if (window.confirm('Delete this group? Evidence without another group will return to the tray.')) void change('Delete group', label(item), state => {
        state.groups = state.groups.filter(group => group.id !== item.id)
        flagFindings(state, finding => finding.groupIds.includes(item.id))
        for (const finding of state.findings) finding.groupIds = finding.groupIds.filter(id => id !== item.id)
      }, true).then(success => { if (success) clear() })
    }}>Delete group</button>
  </div>
}
