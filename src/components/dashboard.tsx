'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, Check, ChevronDown, ChevronRight, Clock3, Database, FileSpreadsheet, FolderKanban, History, Info, LayoutDashboard, LoaderCircle, Plus, RefreshCw, Search, ShieldCheck, SlidersHorizontal, Target, Upload, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { budgetStatus } from '@/lib/rules';
import { hoursFor, number, shortDate, weeklyHours } from '@/lib/metrics';
import type { DashboardData, ImportSummary, WorkOrder } from '@/lib/types';

type View = 'overview' | 'orders' | 'history';
type OrderMetric = WorkOrder & { hours: number; totalHours: number };
const labels = { missing: 'Saknar estimat', over: 'Över estimat', near: '80–100 % förbrukat', within: 'Under 80 %' };
const empty: DashboardData = { workOrders: [], entries: [], currentImport: null, history: [] };

async function jsonResponse(response: Response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Något gick fel. Försök igen.');
  return body;
}

export default function Dashboard() {
  const [data, setData] = useState<DashboardData>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('overview');
  const [search, setSearch] = useState('');
  const [main, setMain] = useState('');
  const [person, setPerson] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('hours');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await jsonResponse(await fetch('/api/dashboard', { cache: 'no-store' }))); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { if (notice) { const timer = setTimeout(() => setNotice(''), 6000); return () => clearTimeout(timer); } }, [notice]);

  const mains = useMemo(() => [...new Map(data.workOrders.map(w => [w.mainId, w.mainName])).entries()], [data.workOrders]);
  const people = useMemo(() => [...new Map(data.entries.map(e => [e.resourceId, e.resource])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'sv')), [data.entries]);
  const allTotals = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data.entries) m.set(e.workOrderKey, (m.get(e.workOrderKey) || 0) + e.hours);
    return m;
  }, [data.entries]);
  const filteredEntries = useMemo(() => data.entries.filter(e => (!person || e.resourceId === person) && (!from || e.date >= from) && (!to || e.date <= to)), [data.entries, person, from, to]);
  const orders = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of filteredEntries) totals.set(e.workOrderKey, (totals.get(e.workOrderKey) || 0) + e.hours);
    return data.workOrders.map(w => ({ ...w, hours: totals.get(w.key) || 0, totalHours: allTotals.get(w.key) || 0 }))
      .filter(w => (!main || w.mainId === main) && (!search || `${w.id} ${w.name} ${w.projectName} ${w.mainName}`.toLocaleLowerCase('sv').includes(search.toLocaleLowerCase('sv'))) && (!status || budgetStatus(w.totalHours, w.estimate) === status) && (!(person || from || to) || totals.has(w.key)))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name, 'sv') : sort === 'risk' ? ((b.estimate === null ? -Infinity : b.totalHours - b.estimate) - (a.estimate === null ? -Infinity : a.totalHours - a.estimate)) || b.hours - a.hours : b.hours - a.hours);
  }, [data.workOrders, filteredEntries, allTotals, main, search, status, sort, person, from, to]);
  const keys = useMemo(() => new Set(orders.map(w => w.key)), [orders]);
  const visibleEntries = useMemo(() => filteredEntries.filter(e => keys.has(e.workOrderKey)), [filteredEntries, keys]);
  const chart = useMemo(() => weeklyHours(visibleEntries), [visibleEntries]);
  const totalHours = hoursFor(visibleEntries);
  const estimated = orders.filter(w => w.estimate !== null);
  const estimate = estimated.reduce((s, w) => s + w.estimate!, 0);
  const comparedHours = estimated.reduce((s, w) => s + w.totalHours, 0);
  const over = orders.filter(w => budgetStatus(w.totalHours, w.estimate) === 'over');
  const attention = [...orders].sort((a, b) => {
    const rank = (w: OrderMetric) => w.estimate === null ? 1 : w.totalHours > w.estimate ? 3 : w.totalHours >= w.estimate * .8 ? 2 : 0;
    return rank(b) - rank(a) || b.totalHours - a.totalHours;
  }).slice(0, 4);
  const selectedOrder = data.workOrders.find(w => w.key === selected);
  const isFiltered = !!(search || main || person || from || to || status);
  const invalidDates = !!(from && to && from > to);
  const clear = () => { setSearch(''); setMain(''); setPerson(''); setFrom(''); setTo(''); setStatus(''); };
  const toggle = (id: string) => setExpanded(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });

  async function save(key: string, hours: number | null) {
    await jsonResponse(await fetch('/api/estimates', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, hours }) }));
    setData(prev => ({ ...prev, workOrders: prev.workOrders.map(w => w.key === key ? { ...w, estimate: hours } : w) }));
    setNotice(hours === null ? 'Estimatet har tagits bort.' : 'Estimatet är sparat.');
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a href="/" className="brand"><span className="brand-mark"><Activity size={22} strokeWidth={2.6} /></span><span>projektledaren<span className="brand-dot">.</span></span></a>
      <div className="workspace"><span className="workspace-avatar">A</span><div><strong>ASSA ABLOY</strong><small>Projektuppföljning</small></div><ChevronDown size={15} /></div>
      <div className="nav-label">ARBETSPLATS</div>
      <nav aria-label="Huvudmeny">
        <button className={view === 'overview' ? 'active' : ''} onClick={() => setView('overview')}><LayoutDashboard size={19} />Översikt</button>
        <button className={view === 'orders' ? 'active' : ''} onClick={() => setView('orders')}><FolderKanban size={19} />Workorders<span className="nav-count">{data.workOrders.length}</span></button>
        <button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}><History size={19} />Importhistorik</button>
      </nav>
      <div className="sidebar-bottom"><div className="local-status"><span className="status-dot" /><strong>Lokal arbetsplats</strong></div><p>Gemensam överblick.<br />Bättre koll på timmarna.</p><div className="sidebar-user"><span>PL</span><div><strong>Projektteamet</strong><small>ASSA · Tid & estimat</small></div></div></div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb">Arbetsplats <ChevronRight size={14} /><strong>{view === 'overview' ? 'Översikt' : view === 'orders' ? 'Workorders' : 'Importhistorik'}</strong></div><div className="topbar-right"><span className="source-badge"><span />Excel som datakälla</span><button className="icon-button" title="Uppdatera data" aria-label="Uppdatera data" onClick={() => void reload()} disabled={loading}><RefreshCw size={17} className={loading ? 'spin' : ''} /></button><span className="avatar">PL</span></div></header>
      <nav className="mobile-nav" aria-label="Mobilmeny"><button className={view === 'overview' ? 'active' : ''} onClick={() => setView('overview')}><LayoutDashboard size={15} />Översikt</button><button className={view === 'orders' ? 'active' : ''} onClick={() => setView('orders')}><FolderKanban size={15} />Workorders</button><button className={view === 'history' ? 'active' : ''} onClick={() => setView('history')}><History size={15} />Importhistorik</button></nav>
      <main>
        <div className="page-heading"><div><div className="eyebrow">ASSA · TID & ESTIMAT</div><h1>{view === 'overview' ? 'Koll på timmarna.' : view === 'orders' ? 'Alla workorders.' : 'Ditt underlag, samlat.'}</h1><p>{view === 'overview' ? 'Från rapporterad tid till en tydligare bild av projekten.' : view === 'orders' ? 'Följ upp utfall och sätt estimat, en workorder i taget.' : 'Se vad som har lästs in och vilket underlag som används just nu.'}</p></div><button className="button primary" onClick={() => setImportOpen(true)}><Plus size={18} />Importera Excel</button></div>
        {error && <div className="alert error" role="alert">{error}<button onClick={() => void reload()}>Försök igen</button></div>}
        {notice && <div className="toast" role="status"><Check size={17} />{notice}<button aria-label="Stäng meddelande" onClick={() => setNotice('')}><X size={15} /></button></div>}
        {loading && !data.currentImport ? <div className="loading"><LoaderCircle className="spin" />Hämtar din arbetsplats…</div> : !data.currentImport ? <section className="empty-state"><span className="empty-icon"><FileSpreadsheet size={38} /></span><div className="eyebrow">EN TYDLIGARE START</div><h2>Er tidrapport har mer att berätta.</h2><p>Ladda upp UBW-exporten för att samla ASSA-projekten,<br className="desktop-only" /> se vart tiden går och lägga in estimat per workorder.</p><button className="button primary" onClick={() => setImportOpen(true)}><Upload size={17} />Välj din första Excel-fil</button><div className="empty-features"><span><ShieldCheck size={17} />ASSA filtreras fram</span><span><Target size={17} />Estimaten sparas</span><span><Database size={17} />Data på er server</span></div></section> : view === 'history' ? <section className="panel history-panel"><div className="panel-heading"><div><h2>Importhistorik</h2><p>De 10 senaste importerna. Senaste underlaget används i översikten.</p></div><History size={20} /></div>{data.history.map(item => <div className="history-row" key={item.id}><span className="file-icon"><FileSpreadsheet size={22} /></span><div className="history-name"><strong>{item.filename}</strong><small>{new Date(item.importedAt).toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm' })} · {item.summary.acceptedRows} tidrader · {item.summary.workOrders} workorders</small><small>{shortDate(item.summary.dateFrom)} – {shortDate(item.summary.dateTo)} · {item.summary.excludedRows} rader bortfiltrerade</small></div><strong>{number(item.summary.hours)} h</strong>{item.id === data.currentImport?.id ? <span className="badge within">Aktivt underlag</span> : <span className="badge neutral">Tidigare underlag</span>}</div>)}</section> : <>
          <div className="data-strip"><div><span className="status-dot" /><strong>Aktuellt underlag</strong><span>{shortDate(data.currentImport.summary.dateFrom)} – {shortDate(data.currentImport.summary.dateTo)} {data.currentImport.summary.dateTo.slice(0, 4)}</span><span className="strip-divider">/</span><span>{data.currentImport.summary.mainProjects} huvudprojekt</span></div><span className="import-time">Importerad {new Date(data.currentImport.importedAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' })}</span></div>
          <section className="filters" aria-label="Filtrera uppföljningen"><div className="search-field"><Search size={17} /><input aria-label="Sök projekt eller workorder" placeholder="Sök projekt eller workorder…" value={search} onChange={e => setSearch(e.target.value)} /></div><select aria-label="Huvudprojekt" value={main} onChange={e => setMain(e.target.value)}><option value="">Alla huvudprojekt</option>{mains.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select><select aria-label="Person" value={person} onChange={e => setPerson(e.target.value)}><option value="">Alla personer</option>{people.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select><div className="date-range"><input type="date" aria-label="Från datum" value={from} onChange={e => setFrom(e.target.value)} /><span>–</span><input type="date" aria-label="Till datum" value={to} onChange={e => setTo(e.target.value)} /></div>{isFiltered && <button className="text-button" onClick={clear}>Rensa</button>}</section>
          {invalidDates && <div className="alert error">Fråndatum måste vara före eller samma som tilldatum.</div>}
          {(from || to || person) && <div className="filter-note"><Info size={15} />Timmar och diagram visar ditt urval. Budgetstatus jämför hela det importerade utfallet med hela estimatet för varje workorder i urvalet.</div>}
          <section className="kpi-grid" aria-label="Nyckeltal">
            <Metric title="Rapporterad tid" value={number(totalHours)} unit="h" icon={<Clock3 size={19} />} detail={`${orders.length} workorders i urvalet`} accent="green" />
            <Metric title="Estimerad tid" value={estimated.length ? number(estimate) : '—'} unit={estimated.length ? 'h' : ''} icon={<Target size={19} />} detail={`${estimated.length} av ${orders.length} workorders har estimat`} />
            <Metric title="Estimat − rapporterat" value={estimated.length ? number(estimate - comparedHours) : '—'} unit={estimated.length ? 'h' : ''} icon={<ArrowDownLeft size={19} />} detail="Hela underlaget · endast estimerade workorders" />
            <Metric title="Över estimat" value={String(over.length)} unit="st" icon={<ArrowUpRight size={19} />} detail={orders.length - estimated.length ? `${orders.length - estimated.length} saknar ännu estimat` : 'Alla workorders har ett estimat'} accent={over.length ? 'red' : undefined} />
          </section>
          {view === 'overview' && <div className="insights-grid"><section className="panel chart-panel"><div className="panel-heading"><div><h2>Tid över tid</h2><p>Rapporterade timmar per vecka</p></div><span className="chart-legend"><span />Utfall</span></div>{chart.length ? <div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{ top: 12, right: 8, bottom: 0, left: -24 }}><CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#e8ece8" /><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#7a857e' }} minTickGap={22} dy={8} /><YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#7a857e' }} /><Tooltip cursor={{ fill: '#f0f4ee' }} formatter={value => [`${number(Number(value))} h`, 'Rapporterat']} labelFormatter={label => `Veckan från ${label}`} contentStyle={{ borderRadius: 10, border: '1px solid #e3e8e0', fontSize: 12 }} /><Bar isAnimationActive={false} dataKey="hours" fill="#9dc18a" radius={[4, 4, 0, 0]} maxBarSize={38} /></BarChart></ResponsiveContainer></div> : <div className="chart-empty">Inga timmar i det här urvalet.</div>}<div className="chart-footer"><span>{visibleEntries.length} tidrader i urvalet</span><strong>{number(totalHours)} h totalt</strong></div></section><section className="panel attention-panel"><div className="panel-heading"><div><h2>Att följa upp</h2><p>Överskridanden och estimat att komplettera</p></div><span className="small-icon"><Target size={17} /></span></div>{attention.length ? attention.map(w => <button className="attention-row" key={w.key} onClick={() => setSelected(w.key)}><span className={`attention-dot ${budgetStatus(w.totalHours, w.estimate)}`} /><div><strong>{w.name}</strong><small>{w.id} · {w.estimate === null ? 'Lägg till ett estimat' : `${number(w.totalHours)} av ${number(w.estimate)} h`}</small></div><ArrowUpRight size={16} /></button>) : <div className="no-results">Inget att visa i urvalet.</div>}<button className="attention-footer" onClick={() => setView('orders')}>Visa alla workorders <ArrowRight size={16} /></button></section></div>}
          <section className="panel orders-panel"><div className="panel-heading"><div><h2>Projekt & workorders <span className="count-bubble">{orders.length}</span></h2><p>Klicka på en workorder för tidrader och manuellt estimat.</p></div><div className="table-controls"><select aria-label="Budgetstatus" value={status} onChange={e => setStatus(e.target.value)}><option value="">Alla statusar</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><select aria-label="Sortering" value={sort} onChange={e => setSort(e.target.value)}><option value="hours">Flest timmar</option><option value="risk">Störst överskridande</option><option value="name">Namn A–Ö</option></select><button className="icon-button" title={expanded.size ? 'Fäll ihop alla projekt' : 'Visa alla projekt'} aria-label={expanded.size ? 'Fäll ihop alla projekt' : 'Visa alla projekt'} onClick={() => setExpanded(expanded.size ? new Set() : new Set(mains.map(([id]) => id)))}><SlidersHorizontal size={16} /></button></div></div>
          {!orders.length ? <div className="no-results"><Search size={24} /><strong>Inga workorders matchar urvalet.</strong><button className="text-button" onClick={clear}>Rensa alla filter</button></div> : <div className="table-scroll"><table><thead><tr><th>HUVUDPROJEKT / WORKORDER</th><th className="numeric">RAPPORTERAT{(from || to || person) && ' I URVALET'}</th><th className="numeric">ESTIMAT</th><th>FÖRBRUKNING · HELA UNDERLAGET</th><th>STATUS</th><th /></tr></thead><tbody>{mains.filter(([id]) => orders.some(w => w.mainId === id)).map(([id, name]) => {
            const group = orders.filter(w => w.mainId === id);
            const isOpen = expanded.has(id);
            const groupEstimated = group.filter(w => w.estimate !== null);
            const projectGroups = [...new Set(group.map(w => w.projectId))];
            return <ProjectRows key={id} id={id} name={name} group={group} estimated={groupEstimated} open={isOpen} toggle={() => toggle(id)} projectGroups={projectGroups} select={setSelected} />;
          })}</tbody></table></div>}
          <div className="table-footer"><span><span className="status-dot" />Endast huvudprojekt med ASSA i namnet</span><span>Estimat sparas även när underlaget byts</span></div></section>
          <div className="page-footnote"><Info size={14} /><span>Utfallet gäller bara timmarna i den importerade filen. Förbrukad budget visar inte hur stor del av arbetet som är färdigt.</span></div>
        </>}
        <footer className="app-footer"><span>projektledaren.</span><span>Lite mer överblick. Lite mindre Excel.</span></footer>
      </main>
    </div>
    {importOpen && <ImportDialog hasData={!!data.currentImport} close={() => setImportOpen(false)} complete={async duplicate => { setImportOpen(false); clear(); await reload(); setNotice(duplicate ? 'Filen är redan inläst. Inga timmar har lagts till.' : 'Excel-filen är importerad. Dina estimat finns kvar.'); }} />}
    {selectedOrder && <OrderDrawer order={selectedOrder} entries={data.entries.filter(e => e.workOrderKey === selectedOrder.key)} close={() => setSelected(null)} save={save} />}
  </div>;
}

function Metric({ title, value, unit, icon, detail, accent }: { title: string; value: string; unit: string; icon: React.ReactNode; detail: string; accent?: string }) {
  return <div className={`metric ${accent || ''}`}><div className="metric-label"><span>{title}</span><span className="metric-icon">{icon}</span></div><div className="metric-value">{value}<span>{unit}</span></div><div className="metric-detail">{detail}</div></div>;
}

function ProjectRows({ name, id, group, estimated, open, toggle, projectGroups, select }: { name: string; id: string; group: OrderMetric[]; estimated: OrderMetric[]; open: boolean; toggle: () => void; projectGroups: string[]; select: (key: string) => void }) {
  return <>
    <tr className="project-row"><td><button className="project-toggle" onClick={toggle} aria-expanded={open}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<span className="folder-icon"><FolderKanban size={17} /></span><span><strong>{name}</strong><small>{id} · {group.length} workorders{estimated.length < group.length ? ` · ${group.length - estimated.length} saknar estimat` : ''}</small></span></button></td><td className="numeric"><strong>{number(group.reduce((s, w) => s + w.hours, 0))} h</strong></td><td className="numeric">{estimated.length ? `${number(estimated.reduce((s, w) => s + w.estimate!, 0))} h` : '—'}</td><td colSpan={3}><span className="group-note">{estimated.length ? `${estimated.length} av ${group.length} estimerade` : 'Redo för era estimat'}</span></td></tr>
    {open && projectGroups.map(project => <RowsForProject key={project} orders={group.filter(w => w.projectId === project)} showHeading={projectGroups.length > 1 || project !== id} select={select} />)}
  </>;
}

function RowsForProject({ orders, showHeading, select }: { orders: OrderMetric[]; showHeading: boolean; select: (key: string) => void }) {
  return <>{showHeading && <tr className="subproject-row"><td colSpan={6}>{orders[0].projectName} <small>{orders[0].projectId}</small></td></tr>}{orders.map(w => {
    const status = budgetStatus(w.totalHours, w.estimate);
    const percentage = w.estimate === null || w.estimate === 0 ? null : w.totalHours / w.estimate * 100;
    return <tr className="order-row" key={w.key}><td><button className="order-name" onClick={() => select(w.key)}><strong>{w.name}</strong><small>{w.id}</small></button></td><td className="numeric">{number(w.hours)} h</td><td className="numeric"><button className={`estimate-link ${w.estimate === null ? 'unset' : ''}`} onClick={() => select(w.key)}>{w.estimate === null ? <><Plus size={12} />Ange estimat</> : `${number(w.estimate)} h`}</button></td><td><BudgetBar hours={w.totalHours} estimate={w.estimate} percentage={percentage} status={status} /></td><td><span className={`badge ${status}`}>{labels[status]}</span></td><td><button className="icon-button" aria-label={`Visa ${w.id}`} onClick={() => select(w.key)}><ArrowUpRight size={16} /></button></td></tr>;
  })}</>;
}

function BudgetBar({ hours, estimate, percentage, status }: { hours: number; estimate: number | null; percentage: number | null; status: string }) {
  return <div className="budget-cell"><div className="budget-track"><span className={status} style={{ width: `${estimate === null ? 0 : percentage === null ? (hours > 0 ? 100 : 0) : Math.max(0, Math.min(percentage, 100))}%` }} /></div><span>{estimate === null ? '—' : percentage === null ? (hours > 0 ? '> 0 h' : '0 %') : `${number(percentage)} %`}</span></div>;
}

function useDialog(close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab') {
        const items = ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]');
        if (!items?.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { last.focus(); event.preventDefault(); }
        else if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault(); }
      }
    };
    document.addEventListener('keydown', handler);
    return () => { document.body.style.overflow = old; document.removeEventListener('keydown', handler); before?.focus(); };
  }, [close]);
  return ref;
}

function ImportDialog({ close, complete, hasData }: { close: () => void; complete: (duplicate: boolean) => Promise<void>; hasData: boolean }) {
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const safeClose = useCallback(() => { if (!busy) close(); }, [busy, close]);
  const ref = useDialog(safeClose);
  const requestId = useRef(0);
  async function preview(f: File) {
    const id = ++requestId.current;
    setFile(f); setSummary(null); setError(''); setBusy(true);
    const form = new FormData(); form.append('file', f); form.append('mode', 'preview');
    try { const result = await jsonResponse(await fetch('/api/import', { method: 'POST', body: form })); if (id === requestId.current) setSummary(result.summary); }
    catch (e) { if (id === requestId.current) setError((e as Error).message); }
    finally { if (id === requestId.current) setBusy(false); }
  }
  async function commit() {
    if (!file) return;
    setBusy(true); setError('');
    const form = new FormData(); form.append('file', file); form.append('mode', 'commit');
    try { const result = await jsonResponse(await fetch('/api/import', { method: 'POST', body: form })); await complete(result.duplicate); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <div className="modal-backdrop" onClick={safeClose}><div className="import-dialog" role="dialog" aria-modal="true" aria-labelledby="import-title" tabIndex={-1} ref={ref} onClick={e => e.stopPropagation()}><div className="dialog-heading"><span className="file-icon"><FileSpreadsheet size={24} /></span><button className="icon-button" aria-label="Stäng import" disabled={busy} onClick={close}><X size={20} /></button></div><h2 id="import-title">Nytt underlag. Ny överblick.</h2><p>Läs in rapporten ”Timesheets approved per project” från UBW.</p><label className={`upload-zone ${drag ? 'drag' : ''} ${busy ? 'disabled' : ''}`} onDragOver={e => { e.preventDefault(); if (!busy) setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); if (!busy && e.dataTransfer.files[0]) void preview(e.dataTransfer.files[0]); }}><input type="file" accept=".xlsx" disabled={busy} aria-label="Välj Excel-fil" onChange={e => { if (e.target.files?.[0]) void preview(e.target.files[0]); }} />{busy ? <LoaderCircle className="spin" size={28} /> : <Upload size={28} />}<strong>{file ? file.name : 'Dra in din Excel-fil här'}</strong><span>{file ? 'Klicka för att välja en annan fil' : 'eller klicka för att välja · .xlsx · högst 10 MB'}</span></label>
      {error && <div className="alert error" role="alert">{error}</div>}
      {summary && <div className="import-preview"><div className="preview-success"><Check size={16} />Underlaget är klart att importera</div><div className="preview-stats"><div><strong>{summary.mainProjects}</strong><span>huvudprojekt</span></div><div><strong>{summary.workOrders}</strong><span>workorders</span></div><div><strong>{number(summary.hours)} h</strong><span>rapporterat</span></div></div><p>{summary.acceptedRows} ASSA-rader · {shortDate(summary.dateFrom)} – {shortDate(summary.dateTo)} {summary.dateTo.slice(0, 4)}</p>{summary.reportPeriod && <p>Rapportens månadsurval: {summary.reportPeriod}</p>}<details><summary>{summary.excludedRows} rader bortfiltrerade · {summary.skippedSummaryRows} summarader överhoppade</summary><ul>{summary.excludedProjects.map(p => <li key={p.id}><span>{p.name}</span><strong>{p.rows} rader</strong></li>)}</ul><p>Endast huvudprojekt med ordet ASSA i namnet ingår. Fristående ABLOY-namn ingår inte automatiskt.</p></details></div>}
      <div className="import-warning"><Info size={18} /><div><strong>{hasData ? 'Det nya underlaget ersätter tidigare timmar.' : 'Varje fil är ett komplett tidunderlag.'}</strong><p>Exportera hela perioden ni vill följa upp. Filer läggs inte ihop. Era manuella estimat sparas och följer workorderns ID.</p></div></div><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={close}>Avbryt</button><button className="button primary" disabled={!summary || busy} onClick={() => void commit()}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{hasData ? 'Ersätt tidunderlaget' : 'Importera underlaget'}</button></div></div></div>;
}

function OrderDrawer({ order, entries, close, save }: { order: WorkOrder; entries: DashboardData['entries']; close: () => void; save: (key: string, hours: number | null) => Promise<void> }) {
  const [value, setValue] = useState(order.estimate === null ? '' : String(order.estimate));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const stableClose = useCallback(() => { if (!busy) close(); }, [close, busy]);
  const ref = useDialog(stableClose);
  const hours = hoursFor(entries);
  const status = budgetStatus(hours, order.estimate);
  const people = [...new Map(entries.map(e => [e.resourceId, e.resource])).entries()].map(([id, name]) => ({ id, name, hours: hoursFor(entries.filter(e => e.resourceId === id)) })).sort((a, b) => b.hours - a.hours);
  const parsed = value.trim() === '' ? null : Number(value.replace(',', '.'));
  const changed = parsed !== order.estimate;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000)) { setError('Ange ett estimat mellan 0 och 100 000 000 timmar.'); return; }
    setBusy(true); setError('');
    try { await save(order.key, parsed); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="drawer-backdrop" onClick={stableClose}><div className="order-drawer" role="dialog" aria-modal="true" aria-labelledby="order-title" tabIndex={-1} ref={ref} onClick={e => e.stopPropagation()}><div className="drawer-top"><span className="eyebrow">WORKORDER · {order.id}</span><button className="icon-button" aria-label="Stäng workorder" disabled={busy} onClick={close}><X size={21} /></button></div><h2 id="order-title">{order.name}</h2><p className="drawer-project">{order.mainName}{order.projectId !== order.mainId && <> / {order.projectName}</>}</p><span className={`badge ${status}`}>{labels[status]}</span><div className="drawer-metrics"><div><span>Rapporterat i underlaget</span><strong>{number(hours)} <small>h</small></strong></div><div><span>Estimat − rapporterat</span><strong>{order.estimate === null ? '—' : number(order.estimate - hours)} <small>{order.estimate !== null && 'h'}</small></strong></div></div><form className="estimate-form" onSubmit={e => void submit(e)}><label htmlFor="estimate">Estimat för hela workordern</label><div><div className="hours-input"><input id="estimate" inputMode="decimal" placeholder="Ange timmar" value={value} onChange={e => setValue(e.target.value)} autoComplete="off" disabled={busy} /><span>timmar</span></div><button className="button primary" disabled={busy || !changed} type="submit">{busy ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}Spara estimat</button></div><small>Tomt fält tar bort estimatet. Värdet sparas separat från Excel-importerna.</small>{error && <div className="alert error" role="alert">{error}</div>}</form><section className="drawer-section"><h3>Fördelning per person <span>{people.length}</span></h3>{people.map(p => <div className="person-row" key={p.id}><span className="person-avatar">{p.name.split(/[ ,]+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('')}</span><span>{p.name}</span><strong>{number(p.hours)} h</strong></div>)}</section><section className="drawer-section"><h3>Tidrapporter <span>{entries.length}</span></h3><p className="subtle">Hela det importerade underlaget för denna workorder.</p><div className="detail-entries">{entries.slice(0, page * 25).map((e, i) => <div className="detail-entry" key={i}><div><strong>{e.resource}</strong><span>{e.date}{e.activity ? ` · ${e.activity}` : ''}</span>{e.text && <p>{e.text}</p>}</div><strong>{number(e.hours)} h</strong></div>)}</div>{entries.length > page * 25 && <button className="button secondary load-more" onClick={() => setPage(p => p + 1)}>Visa fler tidrader</button>}</section><div className="drawer-bottom"><ShieldCheck size={15} />Estimatet följer workordern vid nästa import.</div></div></div>;
}
