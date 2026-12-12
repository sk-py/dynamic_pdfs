import { useEffect, useRef, useState } from 'react';
import { request } from '../api/client';

export function PayloadDialog({ name, path, token, close }: { name:string; path:string; token:string; close:() => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [json, setJson] = useState('');
  const [status, setStatus] = useState('Loading payload...');
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    let active = true;
    request(path, token).then(r => r.json()).then(value => {
      if (active) { setJson(JSON.stringify(value, null, 2)); setStatus(''); }
    }).catch(e => { if (active) setStatus(e.message); });
    return () => { active = false; element.close(); };
  }, [path, token]);
  async function copy() {
    try { await navigator.clipboard.writeText(json); setStatus('Copied'); }
    catch { text.current?.focus(); text.current?.select(); setStatus('Payload selected. Use your copy shortcut.'); }
  }
  return <dialog ref={dialog} aria-labelledby="payload-heading" onCancel={close}>
    <header><div><small>Render payload</small><h2 id="payload-heading">{name}</h2></div>
      <button onClick={close}>Close</button></header>
    <code>POST /render</code>
    {json && <textarea ref={text} aria-label="Render request JSON" readOnly value={json} wrap="off" spellCheck={false}/>}
    <footer><output>{status}</output><button className="primary" disabled={!json} onClick={copy}>Copy JSON</button></footer>
  </dialog>;
}
