import { useState } from 'react';
import { request, type Session } from './api/client';

export function MasterAdminLogin({signedIn,connect}:{signedIn:(session:Session)=>void;connect:(code:string)=>Promise<void>}) {
  const [name,setName] = useState('');
  const [password,setPassword] = useState('');
  const [code,setCode] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  return <section className="login-card">
    <h1>Master admin sign in</h1>
    <form onSubmit={async e=>{
      e.preventDefault();
      setBusy(true);
      setError('');
      try {
        const res = await request('/v1/editor/login','','POST',{username:name,password});
        signedIn(await res.json());
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(false); }
    }}>
      <label>Username<input required autoComplete="username" autoCapitalize="none" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>Password<input required type="password" autoComplete="current-password" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="primary" disabled={busy}>Sign in</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <details><summary>Use a launch code</summary>
      <form onSubmit={e=>{e.preventDefault();void connect(code.trim());}}>
        <label>Launch code<input required autoComplete="off" value={code} onChange={e=>setCode(e.target.value)}/></label>
        <button>Open library</button>
      </form>
    </details>
  </section>;
}
