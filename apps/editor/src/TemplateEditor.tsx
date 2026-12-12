import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { DEFAULT_WATERMARK, GAP_CSS, GAP_SIZES, DEFAULT_MARGINS_MM, IMAGE_SIZE_WIDTHS, SAFE_KEY_REGEX, createExtensions, type PageSettings, type TemplateDef } from '@pdf-templates/schema';
import { ImageUploadButton } from './components/ImageUploadButton';
import { addSampleVariable } from './sampleData';
import { request, type Entry, type Session } from './api/client';

export function TemplateEditor({ entry, session, close }: { entry: Entry; session: Session; close: () => void }) {
  const [name, setName] = useState(entry.name);
  const [saved, setSaved] = useState({ id: entry.id, revision: entry.revision });
  const [message, setMessage] = useState('');
  const [assignments, setAssignments] = useState(entry.assignments ?? [{
    appId: session.appId, companyId: session.companyId, userId: session.userId
  }]);
  const [dataText, setDataText] = useState(JSON.stringify(entry.sample, null, 2));
  const [page, setPage] = useState<PageSettings>(entry.template.page ?? {});
  const watermarkStyle = { ...DEFAULT_WATERMARK, ...page.watermarkStyle };
  const margins = page.marginsMm ?? DEFAULT_MARGINS_MM;
  const layoutVersion = useRef(0);
  const updatePage = <K extends keyof PageSettings>(key: K, value: PageSettings[K]) => {
    layoutVersion.current++;
    setPdfUrl(null);
    setPage(previous => ({ ...previous, [key]: value }));
  };
  const legacyNumbers = [entry.template.header, entry.template.footer].some(doc => /\{page\}|\{total\}/.test(JSON.stringify(doc) ?? ''));

  const [part, setPart] = useState<'body'|'header'|'footer'>('body');
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'error'; msg?: string }>({ kind: 'idle' });
  const lastUrl = useRef<string | null>(null);



  const extensions = useMemo(() => createExtensions({ resizableTables: true }), []);
  const options = { editable:entry.canEdit !== false, extensions, shouldRerenderOnTransaction: true };
  const body = useEditor({ ...options, content: entry.template.body });
  const header = useEditor({ ...options, content: entry.template.header });
  const footer = useEditor({ ...options, content: entry.template.footer });
  const editor = { body, header, footer }[part];
  useEffect(() => () => { if (lastUrl.current) URL.revokeObjectURL(lastUrl.current); }, []);
  if (!editor) return null;

  const ask = (label: string) => {
    const key = window.prompt(label)?.trim();
    if (!key) return null;
    if (!SAFE_KEY_REGEX.test(key)) { window.alert('Use letters, numbers, underscores and dots only, e.g. customer.name'); return null; }
    return key;
  };



  const { doc, selection } = editor.state;
  const index = selection.$from.index(0);
  const blockPos = selection.$from.depth ? selection.$from.before(1) : selection.from;
  const previousPos = index > 0 ? blockPos - doc.child(index - 1).nodeSize : null;
  function spacingControl(label: string, pos: number | null) {
    const block = pos === null ? null : doc.nodeAt(pos);
    return <label>{label}<select disabled={!block} value={block?.attrs.gapAfter ?? 'default'} onChange={event => {
      if (pos === null || !editor) return;
      const value = event.target.value;
      editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'gapAfter', value === 'default' ? null : Number(value)));
      layoutVersion.current++;
      setPdfUrl(null);
    }}>
      <option value="default">Template default</option>
      {GAP_SIZES.map(px => <option value={px} key={px}>{px} px</option>)}
    </select></label>;
  }
  const chain = () => editor.chain().focus();
  const insertVariable = () => {
    const key = ask('Variable key (e.g. customer.name)');
    if (!key || !chain().insertContent({ type: 'variableChip', attrs: { key } }).run()) return;
    try {
      setDataText(addSampleVariable(dataText, key));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'Sample data contains invalid JSON.' : (error as Error).message;
      setMessage('Variable inserted. ' + reason + ' Add the sample field manually.');
    }
  };
  const insertMatrix = () => { const key = ask('Data key holding { columns, rows } (e.g. matrix)'); if (key) chain().insertContent({ type: 'dynamicMatrixTable', attrs: { dataKey: key } }).run(); };
  const setRepeat = () => {
    const current = editor.getAttributes('tableRow').repeatKey as string | null;
    if (current) { chain().updateAttributes('tableRow', { repeatKey: null }).run(); return; }
    const key = ask('Repeat this row for each item in data key (e.g. items)');
    if (key) chain().updateAttributes('tableRow', { repeatKey: key }).run();
  };
  // Alignment buttons act on the selected image, otherwise on the current paragraph/heading.
  const imageSelected = editor.isActive('image');
  const align = (a: 'left' | 'center' | 'right') => {
    if (imageSelected) chain().setImageAlign(a).run();
    else chain().setTextAlign(a).run();
  };
  const isAligned = (a: 'left' | 'center' | 'right') =>
    imageSelected ? editor.getAttributes('image').align === a : editor.isActive({ textAlign: a });
  const isImageWidth = (w: number) => imageSelected && editor.getAttributes('image').width === w;
  const imageWidth = imageSelected ? Number(editor.getAttributes('image').width) || undefined : undefined;
  const insertImage = () => {
    const src = window.prompt('Image URL or data binding such as {{photoUrl}}')?.trim();
    if (src) chain().setImage({ src }).run();
  };




  function draft() {
    const sample = JSON.parse(dataText);
    if (!sample || typeof sample !== 'object' || Array.isArray(sample)) throw new Error('Sample data must be a JSON object');
    const template: TemplateDef = {
      body: body!.getJSON() as TemplateDef['body'],
      header: header?.isEmpty ? undefined : header?.getJSON() as TemplateDef['body'],
      footer: footer?.isEmpty ? undefined : footer?.getJSON() as TemplateDef['body'],
      page
    };
    return { name, template, sample };
  }
  async function save() {
    setStatus({kind:'busy'});
    setMessage('');
    try {
      const path = '/v1/templates' + (saved.id ? '/' + saved.id : '');
      const res = await request(path, session.token, saved.id ? 'PUT' : 'POST', {
        ...draft(), revision: saved.revision, assignments: !session.companyWorkspace && session.role === 'master_admin' ? assignments : undefined
      });
      setSaved(await res.json());
      setMessage('Template saved');
      setStatus({kind:'idle'});
    } catch (e) { setStatus({kind:'error', msg:(e as Error).message}); }
  }
  async function preview() {
    const version = layoutVersion.current;
    setStatus({kind:'busy'});
    try {
      const { template, sample } = draft();
      const res = await request('/v1/editor/preview', session.token, 'POST', { template, data: sample });
      const pdf = await res.blob();
      if (layoutVersion.current !== version) { setStatus({kind:'idle'}); return; }
      const url = URL.createObjectURL(pdf);
      if (lastUrl.current) URL.revokeObjectURL(lastUrl.current);
      lastUrl.current = url;
      setPdfUrl(url);
      setStatus({ kind: 'idle' });
    } catch (e) {
      setStatus({ kind: 'error', msg: (e as Error).message });
    }
  }



  const B = ({ onClick, active, disabled, children, title }: { onClick: () => void; active?: boolean; disabled?: boolean; children: React.ReactNode; title?: string }) => (
    <button type="button" title={title} className={active ? 'active' : ''} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
  );



  return (
    <div className="layout">
      <section className="left">
        <button className="back" onClick={close}>Back to library</button>
        <fieldset className="document-controls" disabled={entry.canEdit===false}>
        <label className="editor-title">Template name<input value={name} onChange={e => setName(e.target.value)} /></label>
        </fieldset>
        <nav aria-label="Document section">{(['header','body','footer'] as const).map(key =>
          <button key={key} aria-pressed={part === key} onClick={() => setPart(key)}>{key}</button>)}</nav>
        <fieldset className="document-controls" disabled={entry.canEdit===false}>
        <style>{GAP_CSS}</style>
        <div className="toolbar">
          <B onClick={() => chain().toggleBold().run()} active={editor.isActive('bold')} title="Bold"><strong>B</strong></B>
          <B onClick={() => chain().toggleItalic().run()} active={editor.isActive('italic')} title="Italic"><em>I</em></B>
          <B onClick={() => chain().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })}>H1</B>
          <B onClick={() => chain().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })}>H2</B>
          <B onClick={() => chain().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })}>H3</B>
          <B onClick={() => chain().toggleBulletList().run()} active={editor.isActive('bulletList')}>• List</B>
          <span className="sep" />
          <details className="tool-menu"><summary>Table</summary><div>
          <B onClick={() => chain().insertTable({ rows: 2, cols: 3, withHeaderRow: true }).run()}>Insert table</B>
          <B onClick={() => chain().addRowAfter().run()}>Add row</B>
          <B onClick={() => chain().addColumnAfter().run()}>Add column</B>
          <B onClick={() => chain().deleteRow().run()}>Delete row</B>
          <B onClick={() => chain().deleteColumn().run()}>Delete column</B>
          <B onClick={() => chain().deleteTable().run()}>Delete table</B>
          <B onClick={() => chain().mergeCells().run()} disabled={!editor.can().mergeCells()} title="Drag across cells to select them, then merge">Merge cells</B>
          <B onClick={() => chain().splitCell().run()} disabled={!editor.can().splitCell()} title="Cursor in a merged cell: split it back">Split cell</B>
          <B onClick={setRepeat} active={!!editor.getAttributes('tableRow').repeatKey} title="Cursor in a row: repeat it per API item">Repeat row</B></div></details>
          <span className="sep" />
          <B onClick={insertVariable}>{'{{ }} Variable'}</B>
          <B onClick={insertMatrix}>Dynamic table</B>
          <B onClick={insertImage}>Image URL</B>
          <ImageUploadButton editor={editor} />
          {imageSelected && <>
          <B onClick={() => chain().setImageSmall().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.small)} title="Click an image first">Small image</B>
          <B onClick={() => chain().setImageMedium().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.medium)} title="Click an image first">Medium image</B>
          <B onClick={() => chain().setImageLarge().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.large)} title="Click an image first">Large image</B></>}
          {imageSelected && <label>
            Image width {imageWidth ? `(${imageWidth} px)` : '(automatic)'}
            <input type="range" min={1} max={Math.max(1200, imageWidth ?? 0)}
              value={imageWidth ?? IMAGE_SIZE_WIDTHS.medium}
              aria-valuetext={imageWidth ? `${imageWidth} pixels` : 'Automatic'}
              onChange={event => editor.commands.updateAttributes('image', {
                width: event.currentTarget.valueAsNumber, height: null
              })} />
          </label>}
          <span className="sep" />
          <details className="tool-menu"><summary>Spacing</summary><div>
            {spacingControl('Before block', previousPos)}
            {spacingControl('After block', blockPos)}
          </div></details>
          <B onClick={() => align('left')} active={isAligned('left')}>Left</B>
          <B onClick={() => align('center')} active={isAligned('center')}>Center</B>
          <B onClick={() => align('right')} active={isAligned('right')}>Right</B>
        </div>
        <EditorContent editor={editor} className="page" />
        <details className="settings"><summary>Page layout</summary><div className="settings-grid">
        <label>Orientation
          <select value={page.orientation ?? 'portrait'} onChange={(e) => updatePage('orientation', e.target.value as 'portrait' | 'landscape')}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </label>
        <fieldset className="page-margins"><legend>Page margins (mm)</legend>
          {(['top', 'right', 'bottom', 'left'] as const).map(side => <label key={side}>{side}
            <input type="number" min="0" max="100" step="any" required defaultValue={margins[side]}
              onChange={e => {
                if (e.currentTarget.validity.valid) updatePage('marginsMm', { ...margins, [side]: e.currentTarget.valueAsNumber });
              }}
              onBlur={e => {
                if (!e.currentTarget.validity.valid) e.currentTarget.value = String(margins[side]);
              }} />
          </label>)}
        </fieldset>
        <label>Header<select value={page.repeatHeader === false ? 'once' : 'all'} onChange={e => updatePage('repeatHeader', e.target.value === 'all')}>
          <option value="all">Every page</option><option value="once">Document start only</option></select></label>
        <label>Footer<select value={page.repeatFooter === false ? 'once' : 'all'} onChange={e => updatePage('repeatFooter', e.target.value === 'all')}>
          <option value="all">Every page</option><option value="once">Document end only</option></select></label>
        <label>Page numbers<select value={page.numbering ?? (legacyNumbers ? 'legacy' : 'off')} onChange={e =>
          updatePage('numbering', e.target.value === 'legacy' ? undefined : e.target.value as PageSettings['numbering'])}>
          {legacyNumbers && <option value="legacy">Use counters in repeating sections</option>}
          <option value="off">Off</option><option value="number">1</option><option value="page">Page 1</option>
          <option value="pageNo">Page No 1</option><option value="total">Page 1 of 3</option></select></label>
        {page.numbering && page.numbering !== 'off' && <>
          <label>Number position<select value={page.numberPosition ?? 'footer'} onChange={e => updatePage('numberPosition', e.target.value as PageSettings['numberPosition'])}>
            <option value="header">Header</option><option value="footer">Footer</option></select></label>
          <label>Number alignment<select value={page.numberAlign ?? 'center'} onChange={e => updatePage('numberAlign', e.target.value as PageSettings['numberAlign'])}>
            <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
        </>}
        <label>Watermark text<input maxLength={80} placeholder="None" value={page.watermark ?? ''} onChange={e => updatePage('watermark', e.target.value)}/></label>
        {page.watermark?.trim() && <>
          {([{key:'opacity', label:'Opacity', unit:'%', min:0, max:100},
             {key:'tilt', label:'Tilt', unit:' deg', min:-90, max:90},
             {key:'size', label:'Font size', unit:' px', min:8, max:200}] as const).map(control =>
            <label key={control.key}>{control.label} ({watermarkStyle[control.key]}{control.unit})
              <input type="range" min={control.min} max={control.max} value={watermarkStyle[control.key]}
                onChange={e => updatePage('watermarkStyle', { ...watermarkStyle, [control.key]:e.target.valueAsNumber })}/>
            </label>)}
          <label>Watermark colour<input type="color" value={watermarkStyle.color}
            onChange={e => updatePage('watermarkStyle', { ...watermarkStyle, color:e.target.value })}/></label>
        </>}
        </div></details>
        <details className="settings"><summary>Sample data</summary><label>JSON<textarea rows={10} value={dataText} onChange={(e) => setDataText(e.target.value)} spellCheck={false} /></label></details>

        {!session.companyWorkspace && session.role === 'master_admin' && <details className="settings"><summary>Assigned users</summary>
          {assignments.map((a, i) => <div className="assignment" key={i}>
            {(['appId','companyId','userId'] as const).map(k => <label key={k}>{k}<input value={a[k]} onChange={e =>
              setAssignments(assignments.map((row,j) => j === i ? {...row,[k]:e.target.value} : row))}/></label>)}
            <button onClick={() => setAssignments(assignments.filter((_,j) => j !== i))}>Remove</button></div>)}
          <button onClick={() => setAssignments([...assignments,{ appId:session.appId,companyId:session.companyId,userId:'' }])}>Assign user</button>
        </details>}
        <button className="primary" disabled={status.kind === 'busy'} onClick={save}>Save template</button>
        </fieldset>
        <output>{message}</output>
        {status.kind === 'error' && <p className="error">{status.msg}</p>}
      </section>
      <section className="right">
        <header className="preview-bar"><h2>PDF preview</h2><button type="button" className="secondary" onClick={preview} disabled={status.kind === 'busy'}>
          {status.kind === 'busy' ? 'Generating...' : 'Preview PDF'}
        </button></header>
        {pdfUrl ? <iframe title="PDF preview" src={pdfUrl} /> : <p className="hint">Click Preview PDF to render the current layout.</p>}
      </section>
    </div>
  );
}
