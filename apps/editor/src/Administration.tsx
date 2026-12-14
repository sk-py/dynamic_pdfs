import { useEffect, useState } from 'react';
import { ApplicationSettings, type HostApplication } from './ApplicationSettings';
import { MasterAdminAccounts } from './MasterAdminAccounts';
import { request, type Session } from './api/client';

type Link = {id:string;companyId:string;appId:string;hostId:string};
type Grant = {kind:'role'|'user';subject:string;branch:string;permission:'view'|'edit'};
type Catalog = {
  apps:HostApplication[]; companies:{id:string;name:string}[]; links:Link[];
  templates:{id:string;name:string;linkId:string|null;sourceId:string|null}[];
  authorities:{appId:string;authority:string;role:string}[];
  users:{linkId:string;userId:string;role:string}[];
  grants:(Grant & {templateId:string})[];
};
const roles = ['user','branch_admin','company_admin','group_admin'];
type Mutate = (path:string,method:string,data:unknown)=>Promise<{id?:string}|undefined>;
const roleOptions = roles.map(r=><option key={r} value={r}>{r.replace('_',' ')}</option>);

function Companies({data,mutate}:{data:Catalog;mutate:Mutate}) {
  const [filter,setFilter]=useState('');
  const [id,setId]=useState('');
  const [name,setName]=useState('');
  const [links,setLinks]=useState<Record<string,string>>({});
  function select(id:string) {
    setId(id);
    setName(data.companies.find(c=>c.id===id)?.name ?? '');
    setLinks(Object.fromEntries(data.links.filter(l=>l.companyId===id).map(l=>[l.appId,l.hostId])));
  }
  return <><label>Find company<input type="search" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <select aria-label="Registered companies" value={id} onChange={e=>select(e.target.value)}><option value="">Register a new company</option>
      {data.companies.filter(c=>c.id===id || c.name.toLowerCase().includes(filter.toLowerCase())).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
    <form onSubmit={async e=>{e.preventDefault();const result=await mutate('/companies','POST',{id:id || undefined,name,links:Object.entries(links).map(([appId,hostId])=>({appId,hostId}))}); if(result?.id) setId(result.id);}}>
      {id && <small>PDF company ID <code>{id}</code></small>}
      <label>Company name<input required value={name} onChange={e=>setName(e.target.value)}/></label>
      {data.apps.map(({id:app})=><div className="admin-line" key={app}><label><input type="checkbox" checked={Object.prototype.hasOwnProperty.call(links,app)} onChange={e=>{
        const next={...links}; if(e.target.checked) next[app]=''; else delete next[app]; setLinks(next);
      }}/> {app.toUpperCase()}</label>{Object.prototype.hasOwnProperty.call(links,app) && <label>Host company ID<input required value={links[app]} onChange={e=>setLinks({...links,[app]:e.target.value})}/></label>}</div>)}
      <button className="primary" disabled={!Object.keys(links).length}>Save company</button>
    </form></>;
}

function Mappings({data,mutate}:{data:Catalog;mutate:Mutate}) {
  const [app,setApp]=useState(data.apps[0].id);
  const [link,setLink]=useState('');
  const [mode,setMode]=useState('authority');
  const [subject,setSubject]=useState('');
  const [role,setRole]=useState('user');
  const records=mode==='authority'?data.authorities.filter(a=>a.appId===app).map(a=>({key:a.authority,role:a.role})):
    data.users.filter(u=>u.linkId===link).map(u=>({key:u.userId,role:u.role}));
  const change=(key:string,value:string|null)=>mutate('/'+mode,'PUT',mode==='authority'?{appId:app,authority:key,role:value}:{linkId:link,userId:key,role:value});
  return <><label>Mapping type<select value={mode} onChange={e=>{setMode(e.target.value);setRole('user');}}><option value="authority">Host authority</option><option value="user">Individual user</option></select></label>
    <AppCompany data={data} app={app} link={link} setApp={setApp} setLink={setLink} company={mode==='user'}/>
    {records.map(r=><div className="admin-line" key={r.key}><code>{r.key}</code><span>{r.role}</span>{(mode!=='authority' || r.key!=='MASTER_ADMIN') && <button onClick={()=>change(r.key,null)}>Remove</button>}</div>)}
    <form onSubmit={e=>{e.preventDefault();void change(subject,role);}}>
      <label>{mode==='authority'?'Host authority ID or key':'External user ID'}<input required value={subject} onChange={e=>setSubject(e.target.value)}/></label>
      <label>PDF role<select value={role} onChange={e=>setRole(e.target.value)}>{roleOptions}{mode==='authority' && <option value="master_admin">Master admin (all companies)</option>}</select></label>
      <button className="primary" disabled={mode==='user' && !link}>Save mapping</button>
    </form></>;
}

function AppCompany({data,app,link,setApp,setLink,company=true}:{data:Catalog;app:string;link:string;setApp:(id:string)=>void;setLink:(id:string)=>void;company?:boolean}) {
  return <><label>Application<select value={app} onChange={e=>{setApp(e.target.value);setLink('');}}>
    {data.apps.map(a=><option key={a.id} value={a.id}>{a.id.toUpperCase()}</option>)}</select></label>
    {company && <label>Company<select value={link} onChange={e=>setLink(e.target.value)}><option value="">Select company</option>
      {data.links.filter(l=>l.appId===app).map(l=><option key={l.id} value={l.id}>{data.companies.find(c=>c.id===l.companyId)?.name} ({l.hostId})</option>)}</select></label>}</>;
}

function Copies({data,mutate}:{data:Catalog;mutate:Mutate}) {
  const [app,setApp]=useState(data.apps[0].id);
  const [link,setLink]=useState('');
  const [copy,setCopy]=useState('');
  const [source,setSource]=useState('');
  const [name,setName]=useState('');
  const [grants,setGrants]=useState<Grant[]>([]);
  const select=(id:string)=>{setCopy(id);setGrants(data.grants.filter(g=>g.templateId===id));};
  const update=(i:number,delta:Partial<Grant>)=>setGrants(grants.map((g,j)=>j===i?{...g,...delta}:g));
  return <><AppCompany data={data} app={app} setApp={setApp} link={link} setLink={id=>{setLink(id);select('');}}/>
    <label>Company template<select value={copy} onChange={e=>select(e.target.value)}><option value="">Assign a new copy</option>
      {data.templates.filter(t=>t.linkId===link).map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
    <form onSubmit={async e=>{
      e.preventDefault();
      if (copy) await mutate('/grants','PUT',{templateId:copy,grants});
      else {
        const result=await mutate('/copies','POST',{sourceId:source,linkId:link,name,grants});
        if(result?.id) setCopy(result.id);
      }
    }}>
      {!copy && <><label>Source template<select required value={source} onChange={e=>{setSource(e.target.value);setName(data.templates.find(t=>t.id===e.target.value)?.name ?? '');}}>
        <option value="">Select template</option>{data.templates.filter(t=>!t.linkId).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>Company copy name<input required value={name} onChange={e=>setName(e.target.value)}/></label></>}
      <fieldset><legend>Access grants</legend>{grants.map((g,i)=><div className="admin-line" key={i}>
        <label>Grant to<select value={g.kind} onChange={e=>update(i,e.target.value==='role'?{kind:'role',subject:'user'}:{kind:'user',subject:''})}><option value="role">Role</option><option value="user">User</option></select></label>
        {g.kind==='role'?<label>Role<select value={g.subject} onChange={e=>update(i,{subject:e.target.value})}>{roleOptions}</select></label>:
          <label>External user ID<input required value={g.subject} onChange={e=>update(i,{subject:e.target.value})}/></label>}
        <label>Branch ID (optional)<input value={g.branch} onChange={e=>update(i,{branch:e.target.value})}/></label>
        <label>Permission<select value={g.permission} onChange={e=>update(i,{permission:e.target.value as Grant['permission']})}><option value="view">View</option><option value="edit">Edit</option></select></label>
        <button type="button" onClick={()=>setGrants(grants.filter((_,j)=>j!==i))}>Remove</button></div>)}
        <button type="button" onClick={()=>setGrants([...grants,{kind:'role',subject:'user',branch:'',permission:'view'}])}>Add grant</button></fieldset>
      <button className="primary" disabled={!link}>{copy?'Save grants':'Assign copy'}</button>
    </form></>;
}

export function Administration({session,close}:{session:Session;close:()=>void}) {
  const [data,setData]=useState<Catalog>();
  const [tab,setTab]=useState('Companies');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const load=async()=>setData(await (await request('/v1/admin/',session.token)).json());
  useEffect(()=>{void load().catch(e=>setStatus(e.message));},[session.token]);
  const mutate:Mutate=async(path,method,body)=>{
    setBusy(true);
    try {const result=await request('/v1/admin'+path,session.token,method,body);await load();setStatus('Saved');return await result.json();}
    catch(e){setStatus((e as Error).message);}finally{setBusy(false);}
  };
  return <main className="library admin"><button onClick={close}>Back to library</button><h1>Administration</h1>
    <nav>{['Applications','Companies','Role mappings','Template assignments',...(session.localAdmin ? ['Master admins'] : [])].map(t=><button aria-pressed={t===tab} key={t} onClick={()=>{setTab(t);setStatus('');}}>{t}</button>)}</nav>
    {data && <fieldset disabled={busy} className="admin-panel">{tab==='Master admins' && session.localAdmin ? <MasterAdminAccounts token={session.token}/> : tab==='Applications'?<ApplicationSettings apps={data.apps} token={session.token} reload={load}/>:tab==='Companies'?<Companies data={data} mutate={mutate}/>:tab==='Role mappings'?<Mappings data={data} mutate={mutate}/>:<Copies data={data} mutate={mutate}/>}</fieldset>}
    <p role="status">{status || (!data?'Loading administration…':'')}</p>
  </main>;
}

