import { useState } from 'react';
import { request } from './api/client';

export type HostApplication = { id:string; origins:string[]; active:boolean };

export function ApplicationSettings({apps,token,reload}:{apps:HostApplication[];token:string;reload:()=>Promise<void>}) {
  const [selected,setSelected] = useState(apps[0]?.id || '');
  const current = apps.find(app=>app.id===selected);
  const [id,setId] = useState('');
  const [origins,setOrigins] = useState(current?.origins.join('\n') || '');
  const [key,setKey] = useState('');
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);

  function select(value:string) {
    setSelected(value);
    setId('');
    setOrigins(apps.find(app=>app.id===value)?.origins.join('\n') || '');
    setKey('');
    setStatus('');
  }

  async function submit(action:'save'|'issue'|'revoke') {
    setBusy(true);
    setStatus('');
    try {
      if (action==='save') {
        const values = origins.split(/[\n,]/).map(s=>s.trim()).filter(Boolean);
        if (current) await request('/v1/admin/applications/'+current.id+'/origins',token,'PUT',{origins:values});
        else {
          await request('/v1/admin/applications',token,'POST',{id,origins:values});
          setSelected(id);
        }
        setStatus('Application settings saved.');
      } else if (current) {
        if (current.active && !window.confirm('The current service key will stop working immediately. Continue?')) return;
        const response = await request('/v1/admin/applications/'+current.id+'/key',token,'POST',{revoke:action==='revoke'});
        const result = await response.json();
        setKey(result.key || '');
        setStatus(action==='revoke'?'Service key revoked.':'Service key generated.');
      }
      await reload();
    } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  return <fieldset disabled={busy}>
    <label>Application<select value={selected} onChange={e=>select(e.target.value)}>
      {apps.map(app=><option key={app.id} value={app.id}>{app.id.toUpperCase()}</option>)}
      <option value="">Register a new application</option>
    </select></label>
    <form onSubmit={e=>{e.preventDefault();void submit('save');}}>
      {!current && <label>Application ID<input required maxLength={63} pattern="[a-z][a-z0-9\-]*" value={id} onChange={e=>setId(e.target.value)} /></label>}
      <label>Allowed iframe origins (one per line)<textarea rows={3} placeholder={'https://crm.example.com\nhttp://localhost:5173'} value={origins} onChange={e=>setOrigins(e.target.value)}/></label>
      <button className="primary">Save application</button>
    </form>
    {current && <><h3>Backend service key</h3>
      <button onClick={()=>void submit('issue')}>{current.active?'Replace service key':'Generate service key'}</button>
      {current.active && <button onClick={()=>void submit('revoke')}>Revoke key</button>}
      {key && <label>Copy this key now and share it securely with the backend team. It is shown once.
        <input readOnly value={key} onFocus={e=>e.target.select()} autoComplete="off" spellCheck={false}/>
        <button type="button" onClick={()=>setKey('')}>Hide key</button></label>}
    </>}
    <p role="status">{status}</p>
  </fieldset>;
}
