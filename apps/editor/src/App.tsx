import { useEffect, useState } from 'react';
import { Administration } from './Administration';
import { MasterAdminLogin } from './MasterAdminLogin';
import { PayloadDialog } from './components/PayloadDialog';
import { TemplateEditor } from './TemplateEditor';
import { request, rememberSession, restoreSession, type Entry, type Session } from './api/client';

export function App() {
  const [session, setSession] = useState<Session|undefined>(restoreSession);
  function signedIn(value:Session) {
    rememberSession(value);
    setEntry(undefined);setAdmin(false);setSelected(undefined);setRows(undefined);
    setSession(value);
  }
  const [entry, setEntry] = useState<Entry>();
  const [admin,setAdmin] = useState(false);
  type Row = { appId?:string;companyId?:string;canEdit?:boolean; id:string; name:string; revision:number; payloadPath:string };
  const [rows, setRows] = useState<Row[]>();
  const [selected, setSelected] = useState<Row>();
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [listVersion, setListVersion] = useState(0);
  const [query, setQuery] = useState('');
  const filtered = rows?.filter(row => (row.name + ' ' + row.id).toLowerCase().includes(query.trim().toLowerCase()));
  const [error, setError] = useState('');
  const embedded = window.parent !== window;
  async function signOut() {
    rememberSession();
    window.location.replace('/login');
  }
  async function connect(launchCode: string) {
    setError('');
    try { signedIn(await (await request('/v1/editor/session', '', 'POST', { launchCode })).json()); }
    catch (e) { setError((e as Error).message); }
  }
  useEffect(() => {
    if (!embedded) return;
    const origins = document.querySelector<HTMLMetaElement>('meta[name="pdf-host-origins"]')?.content
      || import.meta.env.VITE_HOST_ORIGINS || '';
    const allowed = origins.split(',').map((s:string) => s.trim()).filter(Boolean);
    const listener = (event: MessageEvent) => {
      if (event.source === window.parent && allowed.includes(event.origin) &&
          event.data?.type === 'pdf-editor.launch' && typeof event.data.launchCode === 'string') void connect(event.data.launchCode);
    };
    window.addEventListener('message', listener);
    if(!session) for (const origin of allowed) window.parent.postMessage({type:'pdf-editor.ready'}, origin);
    return () => window.removeEventListener('message',listener);
  }, [embedded]);
  useEffect(() => {
    if (!session || entry || admin) return;
    let active = true;
    request('/v1/templates', session.token).then(r => r.json()).then(data => { if (active) setRows(data); })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [session, entry, admin, listVersion]);
  async function remove(row:Row) {
    if (!session || deleting) return;
    setDeleting(true);
    setError('');
    try {
      await request('/v1/templates/' + encodeURIComponent(row.id), session.token, 'DELETE');
      setRows(undefined);
      setConfirmDelete(undefined);
      setListVersion(v=>v+1);
    } catch (e) { setError((e as Error).message); }
    finally { setDeleting(false); }
  }
  async function open(id: string) {
    try { setError(''); setEntry(await (await request('/v1/templates/' + id, session!.token)).json()); }
    catch (e) { setError((e as Error).message); }
  }
  if (!session && !embedded) return <main className="library standalone-login">
    <MasterAdminLogin signedIn={signedIn} connect={connect}/>
    {error && <p role="alert">{error}</p>}
  </main>;
  if (session?.companyWorkspace && session.role==='master_admin' && admin) return <Administration session={session} close={()=>setAdmin(false)}/>;
  if (session && entry) return <TemplateEditor entry={entry} session={session} close={() => { setRows(undefined); setEntry(undefined); }}/>;
  return <main className="library">
    <header><h1>Template library</h1>
    <div className="row-actions">{session?.companyWorkspace && session.role==='master_admin' && <button onClick={()=>setAdmin(true)}>Administration</button>}
    {session?.localAdmin && <button onClick={()=>void signOut()}>Sign out</button>}
    {session && (!session.companyWorkspace || session.role==='master_admin') && <button className="primary"  onClick={() => setEntry({name:'Untitled template', sample:{},
      template:{body:{type:'doc',content:[{type:'paragraph'}]}}})}>Create template</button>}</div></header>
    {session ? <>
      <p>{session.localAdmin ? session.userId : <>{session.appId.toUpperCase()} · Company {session.companyId} · {session.role === 'master_admin' ? 'Master admin' : 'Assigned templates'}</>}</p>
      <div className="list-tools"><h2>Templates <small>{rows?.length}</small></h2>
        <input type="search" aria-label="Search templates" placeholder="Search by name or ID" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <div className="list-panel">{filtered?.length ? filtered.map(row => <article className="template-row" key={row.id}>
        <div className="template-info"><button className="template-name" onClick={() => open(row.id)}>{row.name}</button>
          <code>{row.id}</code>{session.companyWorkspace && <small>{row.appId ? row.appId.toUpperCase()+' ? '+row.companyId : 'Source template'}</small>}</div><small>Rev. {row.revision}</small>
        <div className="row-actions"><button onClick={() => setSelected(row)}>View payload</button>
          <button onClick={() => open(row.id)}>{row.canEdit===false?'View':'Edit'}</button>
          {session.role==='master_admin' && <button disabled={deleting} onClick={()=>setConfirmDelete(row.id)}>Delete</button>}</div>
        {session.role==='master_admin' && confirmDelete===row.id && <div className="delete-confirmation">
          <p>Permanently delete <strong>{row.name}</strong>? {session.companyWorkspace && !row.appId
            ? 'This also deletes every assigned company copy, including its customizations and access grants.'
            : 'This removes the template and its assignments.'}</p>
          <div className="row-actions"><button disabled={deleting} onClick={()=>setConfirmDelete(undefined)}>Cancel</button>
            <button className="primary" disabled={deleting} onClick={()=>void remove(row)}>Confirm deletion</button></div>
        </div>}
      </article>) : <p>{!rows ? 'Loading templates...' : rows.length ? 'No matching templates.' : 'No templates assigned yet.'}</p>}</div>
      {selected && <PayloadDialog name={selected.name} path={selected.payloadPath} token={session.token} close={() => setSelected(undefined)}/>}
    </> : <p>Connecting to your application…</p>}
    {error && <p role="alert" className="error">{error}</p>}
  </main>;
}
