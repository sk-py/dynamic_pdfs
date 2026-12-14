import { useEffect, useState } from 'react';
import { request } from './api/client';

export function MasterAdminAccounts({token}:{token:string}) {
  const [accounts,setAccounts] = useState<{username:string}[]>([]);
  const [name,setName] = useState('');
  const [password,setPassword] = useState('');
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState('');
  const load = async () => setAccounts(await (await request('/v1/admin/accounts/',token)).json());
  useEffect(()=>{void load().catch(e=>setStatus(e.message));},[token]);
  return <>
    <h2>Master admins</h2>
    <ul><li>admin (configured on the server)</li>{accounts.map(a=><li key={a.username}>{a.username}</li>)}</ul>
    <form onSubmit={async e=>{
      e.preventDefault();
      setBusy(true);
      setStatus('');
      try {
        await request('/v1/admin/accounts/',token,'POST',{username:name,password});
        setPassword('');
        setName('');
        await load();
        setStatus('Master admin added.');
      } catch (error) { setStatus((error as Error).message); }
      finally { setBusy(false); }
    }}>
      <label>New username<input required maxLength={100} autoCapitalize="none" value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Password (at least 12 characters)<input type="password" required minLength={12} maxLength={256} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="primary" disabled={busy}>Add master admin</button>
    </form>
    <p role="status">{status}</p>
  </>;
}
