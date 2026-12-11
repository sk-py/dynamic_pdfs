import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { IMAGE_SIZE_WIDTHS, SAFE_KEY_REGEX, createExtensions, textToDoc, type TemplateDef } from '@pdf-templates/schema';
import { ImageUploadButton } from './components/ImageUploadButton';
import exampleTemplate from '../../render-api/templates/service-breakdown.template.json';
import exampleData from '../../render-api/templates/service-breakdown.sample.json';

const DEFAULT_HEADER_TEXT = 'TATSUNO INDIA PRIVATE LIMITED';
const DEFAULT_FOOTER_TEXT = 'System generated report  |  B-31 & B-32 MIDC Industrial Area, Taloja, District Raigad 410208, Maharashtra, India  |  tatsuno.co.in';

export function App() {

  const example = exampleTemplate as unknown as TemplateDef;
  const [dataText, setDataText] = useState(JSON.stringify(exampleData, null, 2));
  const [headerText, setHeaderText] = useState(DEFAULT_HEADER_TEXT);
  const [footerText, setFooterText] = useState(DEFAULT_FOOTER_TEXT);
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'idle' | 'busy' | 'error'; msg?: string }>({ kind: 'idle' });
  const lastUrl = useRef<string | null>(null);



  const editor = useEditor({
    extensions: useMemo(() => createExtensions({ resizableTables: true }), []),
    content: example.body,
    // Tiptap v3 doesn't re-render on selection change by default; the toolbar's active/disabled states need it.
    shouldRerenderOnTransaction: true,
  });



  useEffect(() => () => { if (lastUrl.current) URL.revokeObjectURL(lastUrl.current); }, []);
  if (!editor) return null;

  const ask = (label: string) => {
    const key = window.prompt(label)?.trim();
    if (!key) return null;
    if (!SAFE_KEY_REGEX.test(key)) { window.alert('Use letters, numbers, underscores and dots only, e.g. customer.name'); return null; }
    return key;
  };



  const chain = () => editor.chain().focus();
  const insertVariable = () => { const key = ask('Variable key (e.g. customer.name)'); if (key) chain().insertContent({ type: 'variableChip', attrs: { key } }).run(); };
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
  const insertImage = () => {
    const src = window.prompt('Image URL (must be on the Gotenberg allow-list)')?.trim();
    if (src) chain().setImage({ src }).run();
  };




  // function gets triggered when the user clicks the "Preview PDF" button. It sends the current template and sample data to the server for rendering.
  async function preview() {
    let data: unknown;
    try { data = JSON.parse(dataText); } catch { setStatus({ kind: 'error', msg: 'Sample data is not valid JSON' }); return; }
    const template: TemplateDef = {
      body: editor!.getJSON() as TemplateDef['body'],
      header: headerText.trim()
        ? headerText === DEFAULT_HEADER_TEXT ? example.header : textToDoc(headerText)
        : undefined,
      footer: footerText.trim()
        ? footerText === DEFAULT_FOOTER_TEXT ? example.footer : textToDoc(footerText)
        : undefined,
      page: { ...example.page, size: 'A4', orientation },
    };
    setStatus({ kind: 'busy' });
    try {
      console.log('Rendering template', template, 'with data', data);
      const res = await fetch('/api/render', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ template, data }) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(`${res.status}: ${err.error ?? res.statusText}${err.detail ? ` (${err.detail})` : ''}`);
      }
      const url = URL.createObjectURL(await res.blob());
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
        <div className="toolbar">
          <B onClick={() => chain().toggleBold().run()} active={editor.isActive('bold')}>B</B>
          <B onClick={() => chain().toggleItalic().run()} active={editor.isActive('italic')}>I</B>
          <B onClick={() => chain().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })}>H1</B>
          <B onClick={() => chain().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })}>H2</B>
          <B onClick={() => chain().toggleBulletList().run()} active={editor.isActive('bulletList')}>• List</B>
          <span className="sep" />
          <B onClick={() => chain().insertTable({ rows: 2, cols: 3, withHeaderRow: true }).run()}>Table</B>
          <B onClick={() => chain().addRowAfter().run()}>+Row</B>
          <B onClick={() => chain().addColumnAfter().run()}>+Col</B>
          <B onClick={() => chain().deleteRow().run()}>-Row</B>
          <B onClick={() => chain().deleteColumn().run()}>-Col</B>
          <B onClick={() => chain().deleteTable().run()}>Del table</B>
          <B onClick={() => chain().mergeCells().run()} disabled={!editor.can().mergeCells()} title="Drag across cells to select them, then merge">Merge cells</B>
          <B onClick={() => chain().splitCell().run()} disabled={!editor.can().splitCell()} title="Cursor in a merged cell: split it back">Split cell</B>
          <B onClick={setRepeat} active={!!editor.getAttributes('tableRow').repeatKey} title="Cursor in a row: repeat it per API item">Repeat row</B>
          <span className="sep" />
          <B onClick={insertVariable}>{'{{ }} Variable'}</B>
          <B onClick={insertMatrix}>Dynamic table</B>
          <B onClick={insertImage}>Image URL</B>
          <ImageUploadButton editor={editor} />
          <B onClick={() => chain().setImageSmall().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.small)} title="Click an image first">Small image</B>
          <B onClick={() => chain().setImageMedium().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.medium)} title="Click an image first">Medium image</B>
          <B onClick={() => chain().setImageLarge().run()} disabled={!imageSelected} active={isImageWidth(IMAGE_SIZE_WIDTHS.large)} title="Click an image first">Large image</B>
          <span className="sep" />
          <B onClick={() => align('left')} active={isAligned('left')}>Left</B>
          <B onClick={() => align('center')} active={isAligned('center')}>Center</B>
          <B onClick={() => align('right')} active={isAligned('right')}>Right</B>
        </div>
        <EditorContent editor={editor} className="page" />
        <label>Header (supports {'{{key}}'})<input value={headerText} onChange={(e) => setHeaderText(e.target.value)} /></label>
        <label>Footer (supports {'{{key}}'}, {'{page}'}, {'{total}'})<input value={footerText} onChange={(e) => setFooterText(e.target.value)} /></label>
        <label>Orientation
          <select value={orientation} onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </label>
        <label>Sample data (JSON)<textarea rows={10} value={dataText} onChange={(e) => setDataText(e.target.value)} spellCheck={false} /></label>
        <button type="button" className="primary" onClick={preview} disabled={status.kind === 'busy'}>
          {status.kind === 'busy' ? 'Generating...' : 'Generate PDF'}
        </button>
        {status.kind === 'error' && <p className="error">{status.msg}</p>}
      </section>
      <section className="right">
        {pdfUrl ? <iframe title="PDF preview" src={pdfUrl} /> : <p className="hint">The preview is the real PDF from Gotenberg, not an approximation. The editor view is only a rough guide.</p>}
      </section>
    </div>
  );
}
