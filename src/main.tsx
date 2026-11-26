import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, ArrowDownToLine, ArrowRight, BookOpen, ClipboardList, Database, FileText, FlaskConical, LayoutDashboard, Network, Plus, X } from 'lucide-react'
import { evidenceCounts, label, unique, unassigned, type Workspace } from './domain'
import { repository, type Mutation } from './repository'
import { Badge, Empty, Field, PageHeading, WorkspaceContext, download, readable, useWorkspace, type Route } from './shared'
import { Observations } from './observations'
import { Criteria, Findings } from './findings'
import './style.css'

const Board = lazy(() => import('./board').then(module => ({ default: module.Board })))

const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'observations', label: 'Observations', icon: ClipboardList },
  { id: 'board', label: 'Affinity board', icon: Network },
  { id: 'criteria', label: 'Criteria library', icon: BookOpen },
  { id: 'findings', label: 'Findings', icon: FileText },
  { id: 'storage', label: 'Data & audit', icon: Database },
] as const
function locationRoute() {
  const [route, id] = window.location.hash.slice(1).split('/')
  return { route: (navigation.some(item => item.id === route) ? route : 'overview') as Route, id: id ? decodeURIComponent(id) : '' }
}
function App() {
  const [data, setData] = useState<Workspace>()
  const [current, setCurrent] = useState(locationRoute)
  const [actor, setActor] = useState(() => localStorage.getItem('affinitize-actor') ?? 'Local evaluator')
  const [notice, setNotice] = useState<{ text: string; error: boolean }>()
  useEffect(() => {
    const listener = () => { setCurrent(locationRoute()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }, [])
  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    const error = (reason: unknown) => { if (active) setNotice({ text: String(reason), error: true }) }
    repository.initialize().then(() => {
      if (active) unsubscribe = repository.watch(setData, error)
    }).catch(error)
    return () => { active = false; unsubscribe?.() }
  }, [])
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 4200)
    return () => clearTimeout(timer)
  }, [notice])
  const go = (route: Route, id?: string) => { window.location.hash = route + (id ? '/' + encodeURIComponent(id) : '') }
  async function perform(task: () => Promise<void>, success: string) {
    try { await task(); setNotice({ text: success, error: false }); return true }
    catch (error) { setNotice({ text: error instanceof Error ? error.message : String(error), error: true }); return false }
  }
  const change = (action: string, target: string, mutate: Mutation, board?: boolean, by = actor) =>
    perform(() => repository.change(action, target, by, mutate, board), action + ' saved.')
  const route = current.route
  return <>
    <a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview"><span className="brand-icon"><Network size={21}/></span><span>Affinitize<small>Evaluation workspace</small></span></a>
        <nav aria-label="Main navigation">{navigation.map(item => <a key={item.id} href={'#' + item.id} aria-current={route === item.id ? 'page' : undefined}><item.icon size={17}/>{item.label}</a>)}</nav>
        <div className="sidebar-footer"><FlaskConical size={17}/><span>Fictional workspace<small>Local browser storage</small></span></div>
      </aside>
      <div className="app-content">
        <div className="topbar"><span><FlaskConical size={16}/><span>{data?.evaluation.plant ?? 'Evaluation workspace'}</span></span><button className="primary" onClick={() => go('observations', 'new')}><Plus size={17}/> New observation</button></div>
        <main id="main-content" tabIndex={-1} className={route === 'board' ? 'main board-main' : 'main'}>
          {data ? <WorkspaceContext.Provider value={{ data, actor, go, change, perform }}>
            {route === 'overview' && <Overview/>}
            {route === 'observations' && <Observations id={current.id}/>}
            {route === 'board' && <Suspense fallback={<Empty>Opening affinity board…</Empty>}><Board/></Suspense>}
            {route === 'criteria' && <Criteria id={current.id}/>}
            {route === 'findings' && <Findings id={current.id}/>}
            {route === 'storage' && <Storage setActor={value => { setActor(value); localStorage.setItem('affinitize-actor', value) }}/>}
          </WorkspaceContext.Provider> : <Empty>{notice?.error ? 'The local workspace could not be opened.' : 'Opening local workspace…'}</Empty>}
        </main>
      </div>
    </div>
    {notice && <div className={'notice ' + (notice.error ? 'error' : '')} role={notice.error ? 'alert' : 'status'}>{notice.text}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice(undefined)}><X size={16}/></button></div>}
  </>
}

function Overview() {
  const { data, go } = useWorkspace()
  const active = data.observations.filter(item => item.status !== 'archived')
  const validated = data.aspects.filter(item => item.status === 'validated').length
  const cards = [
    { title: 'Observations', value: active.length, detail: unique(active.map(item => item.eventId)).length + ' distinct events', icon: ClipboardList, route: 'observations' },
    { title: 'Validated aspects', value: validated, detail: data.aspects.filter(item => item.status !== 'archived').length + ' total evidence aspects', icon: Activity, route: 'board' },
    { title: 'Unassigned aspects', value: unassigned(data).length, detail: 'Evidence awaiting grouping', icon: Network, route: 'board' },
    { title: 'Candidate AFIs', value: data.findings.filter(item => item.type === 'afi' && item.status === 'candidate').length, detail: 'Areas for Improvement', icon: FileText, route: 'findings' },
    { title: 'Candidate Strengths', value: data.findings.filter(item => item.type === 'strength' && item.status === 'candidate').length, detail: 'Beneficial practices', icon: BookOpen, route: 'findings' },
  ] as const
  return <>
    <PageHeading title="Evaluation overview" description="Capture source facts, group related evidence and develop candidate findings."/>
    <div className="stats">{cards.map(card => <button className="stat" key={card.title} onClick={() => go(card.route, card.title === 'Candidate Strengths' ? 'strength' : undefined)}><span className="stat-icon"><card.icon size={19}/></span><strong>{card.value}</strong><b>{card.title}</b><small>{card.detail}</small></button>)}</div>
    <div className="dashboard-grid">
      <section className="panel"><div className="panel-heading"><div><h2>Affinity groups</h2><p>Evidence themes across observations and events</p></div><button onClick={() => go('board')}>Open board <ArrowRight size={15}/></button></div>
        {data.groups.length ? data.groups.map(group => { const counts = evidenceCounts(data, group.aspectIds); return <div className="summary-row" key={group.id}><span className={'dot ' + group.type}/><div><strong>{group.title}</strong><small>{counts.aspects} aspects · {counts.observations} observations · {counts.events} events</small></div><Badge tone={group.type}>{readable(group.type)}</Badge></div> }) : <Empty>No groups yet.</Empty>}
      </section>
      <section className="panel"><div className="panel-heading"><div><h2>Recent observations</h2><p>Open an observation to inspect the source facts</p></div></div>
        {[...active].sort((a, b) => (b.updatedAt ?? b.date).localeCompare(a.updatedAt ?? a.date)).slice(0, 5).map(item => <button className="summary-row row-button" key={item.id} onClick={() => go('observations', item.id)}><div><strong>{item.activity}</strong><small>{label(item)} · {item.function}</small></div><Badge tone={item.status}>{readable(item.status)}</Badge></button>)}
        {!active.length && <Empty>No observations yet.</Empty>}
      </section>
    </div>
    <div className="callout"><FlaskConical size={19}/><div><strong>Fictional training data</strong><p>Illustrative criteria are independently authored. This local prototype is not an official WANO product. Browser storage is unencrypted and unsuitable for sensitive plant data.</p></div></div>
  </>
}

function Storage({ setActor }: { setActor: (value: string) => void }) {
  const { data, actor, perform } = useWorkspace()
  return <>
    <PageHeading title="Data & audit" description="Manage local data, backups and the activity history."/>
    <section className="panel padded"><h2>Workspace data</h2><p>Browser storage is unencrypted and unsuitable for sensitive plant data. Reviewer and actor names are self-declared.</p>
      <div className="toolbar"><Field label="Local actor"><input value={actor} onChange={e => setActor(e.target.value)}/></Field></div>
      <div className="toolbar">
        <button onClick={() => void perform(async () => {
          const exported = await repository.export(actor)
          download('affinitize-workspace.json', JSON.stringify(exported, null, 2))
        }, 'Workspace exported.')}><ArrowDownToLine size={16}/> Export workspace JSON</button>
        <Field label="Import workspace JSON"><input type="file" accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file && window.confirm('Replace the local workspace with this JSON file?')) void perform(async () => repository.replace(JSON.parse(await file.text()), actor), 'Workspace imported.')
        }}/></Field>
        <button className="danger" onClick={() => {
          if (window.confirm('Reset to the fictional seed dataset? This replaces all local records and activity history.')) void perform(() => repository.replace(null, actor, true), 'Demonstration reset.')
        }}>Reset demonstration</button>
      </div>
    </section>
    <section className="panel padded"><h2>Activity history</h2>{data.audit.length ? <div className="table-scroll"><table><thead><tr><th>Action</th><th>Target</th><th>Actor</th><th>Time</th></tr></thead><tbody>{[...data.audit].reverse().map(item => <tr key={item.id}><td>{item.action}</td><td>{item.target}</td><td>{item.actor}</td><td>{new Date(item.at).toLocaleString()}</td></tr>)}</tbody></table></div> : <Empty>No local activity yet.</Empty>}</section>
  </>
}

createRoot(document.getElementById('root')!).render(<App/>)
