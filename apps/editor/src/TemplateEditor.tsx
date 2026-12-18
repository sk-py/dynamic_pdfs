import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import {MatrixSample,SampleContext} from './components/MatrixSample';
import { DEFAULT_WATERMARK, GAP_CSS, GAP_SIZES, TABLE_BORDER_CSS, DEFAULT_MARGINS_MM, IMAGE_SIZE_WIDTHS, SAFE_KEY_REGEX, createExtensions, type PageSettings, type TemplateDef } from '@pdf-templates/schema';
import { DOMSerializer, type Node as DocumentNode } from '@tiptap/pm/model';
import { TextTools } from './components/TextTools';
import { CellTextTools } from './components/CellTextTools';
import { ELEMENT_BORDER_CSS } from '@pdf-templates/schema';
import { NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { ImageUploadButton } from './components/ImageUploadButton';
import { TablePicker, RuleForm } from './components/InsertLayout';
import { PaneDivider } from './components/PaneDivider';
import { addSampleVariable } from './sampleData';
import {planRename,references,type Section} from './renameVariable';
import { request, type Entry, type Session } from './api/client';

const SamplePayloadEditor = lazy(() => import('./components/SamplePayloadEditor'));

const B = ({ onClick, active, disabled, children, title }: { onClick: () => void; active?: boolean; disabled?: boolean; children: React.ReactNode; title?: string }) => (
  <button type="button" title={title} className={active ? 'active' : ''} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{children}</button>
);

function imageView(node: DocumentNode) {
  const binding = /^\{\{([^{}]+)\}\}$/.exec(node.attrs.src);
  if (!binding) return { dom: DOMSerializer.fromSchema(node.type.schema).serializeNode(node) as HTMLElement };
  const dom = document.createElement('span');
  dom.className = 'bound-image';
  if (node.attrs.elementBorder) dom.dataset.elementBorder = '';
  if (GAP_SIZES.includes(node.attrs.elementPadding)) dom.dataset.elementPadding = String(node.attrs.elementPadding);
  dom.textContent = 'Image · ' + binding[1];
  dom.style.width = (Number(node.attrs.width) || IMAGE_SIZE_WIDTHS.medium) + 'px';
  if (node.attrs.align !== 'left') dom.style.marginLeft = node.attrs.align ? 'auto' : '0';
  if (node.attrs.align !== 'right') dom.style.marginRight = 'auto';
  if (node.attrs.gapAfter != null) dom.dataset.gapAfter = String(node.attrs.gapAfter);
  if (node.attrs.gapBefore != null) dom.dataset.gapBefore = String(node.attrs.gapBefore);
  return { dom };
}

export function TemplateEditor({ entry, session, close,onCreated }: { entry: Entry; session: Session; close: () => void;onCreated:(id:string)=>void }) {
  const [name, setName] = useState(entry.name);
  const [pane,setPane]=useState<'both'|'editor'|'preview'>('both');
  const [editorShare,setEditorShare]=useState(50);
  const [saved, setSaved] = useState({ id: entry.id, revision: entry.revision });
  const [toast,setToast]=useState<{text:string;error:boolean}|null>(null);
  const [layoutTool,setLayoutTool]=useState<'table'|'rule'|null>(null);
  const editedRule=useRef<DocumentNode|null>(null);
  const notify=(text:string,error=true)=>setToast({text,error});
  useEffect(()=>{
    if (!toast) return;
    const timer=window.setTimeout(()=>setToast(null),toast.error?9000:4500);
    return ()=>window.clearTimeout(timer);
  },[toast]);
  const [assignments, setAssignments] = useState(entry.assignments ?? [{
    appId: session.appId, companyId: session.companyId, userId: session.userId
  }]);
  const [dataText, setDataText] = useState(JSON.stringify(entry.sample, null, 2));
  const [rename,setRename]=useState<{name:string;all:boolean}|null>(null);
  const renameDialog=useRef<HTMLDialogElement>(null);
  const undoRenames=useRef<Array<{ready:(text:string)=>boolean;undo:()=>void}>>([]);
  const undoButton=useRef<HTMLButtonElement>(null);
  useEffect(()=>{if(rename && !renameDialog.current?.open)renameDialog.current?.showModal()},[rename]);
  const [loadSampleEditor, setLoadSampleEditor] = useState(false);
  const [page, setPage] = useState<PageSettings>(entry.template.page ?? {});
  const watermarkStyle = { ...DEFAULT_WATERMARK, ...page.watermarkStyle };
  const margins = page.marginsMm ?? DEFAULT_MARGINS_MM;
  const [showMargins, setShowMargins] = useState(false);
  const [elementChoice,setElementChoice] = useState('');
  const frame = page.pageFrame;
  const frameInset = frame ? frame.marginMm + frame.paddingMm + frame.widthPt*25.4/72 : 0;
  const [withHeader, setWithHeader] = useState(true);
  const [field, setField] = useState<'variable'|'matrix'|'repeat'|'url'|'editUrl'|'image'|null>(null);
  const editImage = useRef<DocumentNode | null>(null);
  const [fieldValue, setFieldValue] = useState('');
  const sheet = page.size === 'Letter' ? [215.9,279.4] : [210,297];
  if (page.orientation === 'landscape') sheet.reverse();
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



  const sample = useMemo(()=>{try{return JSON.parse(dataText)}catch{return {}}},[dataText]);
  const extensions = useMemo(() => createExtensions({ resizableTables: true, matrixView:ReactNodeViewRenderer(MatrixSample), imageView:({node}) => imageView(node) }), []);
  const toolbar = useRef<HTMLDivElement>(null);
  const [menu,setMenu] = useState<{x:number;y:number;more:boolean}|null>(null);
  const [recent,setRecent] = useState<string[]>([]);
  useEffect(()=>{
    if (!menu) return;
    const close=(e:PointerEvent)=>{if (!(e.target as Element).closest('.editor-popup,.context-tools')) setMenu(null)};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null)};
    document.addEventListener('pointerdown',close,true);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',close,true);document.removeEventListener('keydown',escape)};
  },[menu]);
  const options = { editable:entry.canEdit !== false, extensions, shouldRerenderOnTransaction: true };
  const body = useEditor({ ...options, content: entry.template.body });
  const header = useEditor({ ...options, content: entry.template.header });
  const footer = useEditor({ ...options, content: entry.template.footer });
  const editor = { body, header, footer }[part];
  const saveButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function shortcut(event:KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if(key==='z' && undoButton.current && !undoButton.current.disabled &&
          (event.target as Element)?.closest('.ProseMirror,.monaco-editor,.document-controls') &&
          (!(event.target as Element).closest('input,textarea') || (event.target as Element).closest('.monaco-editor'))){
        event.preventDefault();event.stopPropagation();undoButton.current.click();return;
      }
      if (key !== 's' && key !== 'p') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) (key === 's' ? saveButton : previewButton).current?.click();
    }
    function closeMenus(event:PointerEvent) {
      for (const menu of document.querySelectorAll<HTMLDetailsElement>('details.tool-menu[open]'))
        if (!menu.contains(event.target as Node)) menu.open=false;
    }
    window.addEventListener('keydown',shortcut,true);
    document.addEventListener('pointerdown',closeMenus,true);
    return () => {
      window.removeEventListener('keydown',shortcut,true);
      document.removeEventListener('pointerdown',closeMenus,true);
    };
  },[]);
  useEffect(() => () => { if (lastUrl.current) URL.revokeObjectURL(lastUrl.current); }, []);
  if (!editor) return null;

  const openField = (next: typeof field) => {
    setLayoutTool(null);
    setField(next);
    setFieldValue('');
  };



  const { doc, selection } = editor.state;
  const selectedBinding=selection instanceof NodeSelection ? selection.node : null;
  const bindingKey=selectedBinding?.type.name==='variableChip' ? selectedBinding.attrs.key :
    selectedBinding?.type.name==='dynamicMatrixTable' ? selectedBinding.attrs.dataKey : null;
  const editors={header:header!,body:body!,footer:footer!};
  const sections=Object.keys(editors) as Section[];
  function prepareRename() {
    if(!rename || !bindingKey)return;
    const refs=references({header:header!.state.doc,body:body!.state.doc,footer:footer!.state.doc});
    const selected=refs.find(ref=>ref.section===part && ref.pos===selection.from);
    if(!selected)throw Error('Select a variable to rename.');
    return planRename(refs,selected,dataText,rename.name.trim(),rename.all);
  }
  let plan:ReturnType<typeof prepareRename>;
  let renameError='';
  try {plan=prepareRename()}catch(e){renameError=(e as Error).message}
  function applyRename() {
    if(!plan)return;
    const {changes,text}=plan;
    function update(reverse:boolean){
      for(const section of sections){
        const target=editors[section];
        const tr=target.state.tr;
        for(const ref of changes.filter(ref=>ref.section===section)){
          const original=ref.attr==='src'?'{{'+ref.key+'}}':ref.key;
          tr.setNodeAttribute(ref.pos,ref.attr,reverse?original:ref.value);
        }
        if(tr.docChanged)target.view.dispatch(tr.setMeta('addToHistory',false));
      }
      setDataText(reverse?dataText:text);
      layoutVersion.current++;setPdfUrl(null);
    }
    update(false);
    const after=sections.map(s=>editors[s].state.doc);
    undoRenames.current.push({ready:value=>value===text && sections.every((s,i)=>editors[s].state.doc.eq(after[i])),undo:()=>update(true)});
    setRename(null);notify('Variable updated',false);
  }
  function openRename(){if(bindingKey){setMenu(null);setRename({name:bindingKey,all:false})}}
  const borderTargets = [];
  if (selection instanceof NodeSelection) borderTargets.push({node:selection.node, pos:selection.from});
  for (let depth = selection.$from.depth; depth > 0; depth--) {
    borderTargets.push({node:selection.$from.node(depth), pos:selection.$from.before(depth)});
  }
  const index = selection.$from.index(0);
  const blockPos = selection.$from.depth ? selection.$from.before(1) : selection.from;
  const previousPos = index > 0 ? blockPos - doc.child(index - 1).nodeSize : null;
  const elements = borderTargets.filter(({node}) => 'elementBorder' in node.attrs);
  const choiceKey = (pos:number) => [part,selection.from,selection.to,pos].join('/');
  const target = elements.find(({pos}) => choiceKey(pos) === elementChoice) ?? elements[0];
  function formatElement(attribute:string,value:boolean|number|null) {
    if (!editor || !target) return;
    editor.view.dispatch(editor.state.tr.setNodeAttribute(target.pos,attribute,value));
    layoutVersion.current++;
    setPdfUrl(null);
  }
  function spacingControl(label: string, pos: number | null, attribute = 'gapAfter') {
    const block = pos === null ? null : doc.nodeAt(pos);
    return <label>{label}<select disabled={!block} value={block?.attrs[attribute] ?? 'default'} onChange={event => {
      if (pos === null || !editor) return;
      const value = event.target.value;
      editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, attribute, value === 'default' ? null : Number(value)));
      layoutVersion.current++;
      setPdfUrl(null);
    }}>
      <option value="default">Template default</option>
      {GAP_SIZES.map(px => <option value={px} key={px}>{px} px</option>)}
    </select></label>;
  }
  const chain = () => editor.chain().focus();
  const insertField = () => {
    const key = fieldValue.trim();
    if (!key || !field) return;
    if (field === 'editUrl' && (!(editor.state.selection instanceof NodeSelection) || editor.state.selection.node !== editImage.current)) {
      notify('Select the image again to change its URL.');
      setField(null);
      return;
    }
    if (field !== 'url' && field !== 'editUrl' && !SAFE_KEY_REGEX.test(key)) return;
    const inRepeatRow = !!editor.getAttributes('tableRow').repeatKey;
    const commands = chain();
    const inserted = field === 'variable' ? commands.insertContent({type:'variableChip',attrs:{key}}).run()
      : field === 'matrix' ? commands.insertContent({type:'dynamicMatrixTable',attrs:{dataKey:key,withHeader}}).run()
      : field === 'repeat' ? commands.updateAttributes('tableRow',{repeatKey:key}).run()
      : field === 'image' ? commands.setImage({src:'{{'+key+'}}', width:IMAGE_SIZE_WIDTHS.medium}).run()
      : field === 'editUrl' ? commands.updateAttributes('image',{src:key}).run()
      : commands.setImage({src:key}).run();
    if (!inserted) return;
    setField(null);
    if (field !== 'matrix' && field !== 'variable' && (field !== 'image' || inRepeatRow)) return;
    try {
      setDataText(addSampleVariable(dataText, key, field === 'matrix'));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'Sample data contains invalid JSON.' : (error as Error).message;
      notify('Variable inserted. ' + reason + ' Add the sample field manually.');
    }
  };
  const setRepeat = () => {
    const current = editor.getAttributes('tableRow').repeatKey as string | null;
    if (current) { chain().updateAttributes('tableRow', { repeatKey: null }).run(); return; }
    openField('repeat');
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
  const table = borderTargets.find(({node})=>node.type.name === 'table' || node.type.name === 'dynamicMatrixTable');
  const tableType = table?.node.type.name ?? 'table';
  let tableName = table?.node.attrs.dataKey;
  if (table && !tableName) {
    let number = 1;
    doc.nodesBetween(0,table.pos,(node,pos)=>{
      if (pos < table.pos && ['table','dynamicMatrixTable'].includes(node.type.name)) number++;
    });
    tableName = 'Table ' + number;
  }
  const hasTable = !!table;
  const cell = borderTargets.find(({node})=>node.type.name === 'tableCell' || node.type.name === 'tableHeader');
  const singleCell = selection instanceof CellSelection
    ? (selection.$anchorCell.pos === selection.$headCell.pos && selection.$anchorCell.nodeAfter
      ? {node: selection.$anchorCell.nodeAfter, pos: selection.$anchorCell.pos} : undefined)
    : cell;
  const paragraph = borderTargets.find(({node})=>node.type.name === 'paragraph' || node.type.name === 'heading');
  function setAttribute(pos:number,key:string,value:unknown) {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setNodeAttribute(pos,key,value));
    layoutVersion.current++;
    setPdfUrl(null);
  }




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
    setToast(null);
    try {
      const path = '/v1/templates' + (saved.id ? '/' + saved.id : '');
      const res = await request(path, session.token, saved.id ? 'PUT' : 'POST', {
        ...draft(), revision: saved.revision, assignments: !session.companyWorkspace && session.role === 'master_admin' ? assignments : undefined
      });
      const revision=await res.json();
      setSaved(revision);
      if(!saved.id)onCreated(revision.id);
      notify('Template saved',false);
      setStatus({kind:'idle'});
    } catch (e) { setStatus({kind:'idle'}); notify((e as Error).message); }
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
      setStatus({kind:'idle'}); notify((e as Error).message);
    }
  }






  const commands = Array.from(toolbar.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
  const commandKey = (button:HTMLButtonElement) => ['Bold','Italic'].includes(button.title) ? button.title : button.textContent?.trim() || button.title;
  const commandNames:Record<string,string> = {H1:'Heading 1',H2:'Heading 2',H3:'Heading 3',Left:'Align left',Center:'Align center',Right:'Align right'};
  const availableRecent = recent.filter(key=>commands.some(button=>commandKey(button)===key));
  const menuCommand = (key:string) => {
    const button=commands.find(button=>commandKey(button)===key);
    return button && <B key={key} active={button.classList.contains('active') || button.getAttribute('aria-pressed')==='true'}
      disabled={button.disabled} onClick={()=>button.click()}>{commandNames[key] ?? key}</B>;
  };
  const menuPosition = menu ? {left:Math.max(4,Math.min(menu.x,window.innerWidth-(menu.more?360:240)-8)),top:menu.y,maxHeight:`calc(100dvh - ${menu.y+8}px)`} : undefined;
  return (
    <div className="layout" data-pane={pane} style={{'--editor-share':editorShare+'%'} as React.CSSProperties}>
      <section className="left" hidden={pane==='preview'}>
        <div className="pane-actions">
        <button className="back" onClick={close}>Back to library</button>
        <button onClick={()=>{setMenu(null);setPane(pane==='both'?'preview':'both')}}>{pane==='both'?'Hide editor':'Show preview'}</button>
        </div>
        <fieldset className="document-controls" disabled={entry.canEdit===false}>
        <label className="editor-title">Template name<input value={name} onChange={e => setName(e.target.value)} /></label>
        </fieldset>
        <nav aria-label="Document section">{(['header','body','footer'] as const).map(key =>
          <button key={key} aria-pressed={part === key} onClick={() => {setPart(key); setField(null);setLayoutTool(null);}}>{key}</button>)}</nav>
        <label className="guide-toggle"><input type="checkbox" checked={showMargins} onChange={e => setShowMargins(e.target.checked)} /> Show margin guides</label>
        <fieldset className="document-controls" disabled={entry.canEdit===false}>
        <style>{GAP_CSS + TABLE_BORDER_CSS + ELEMENT_BORDER_CSS}</style>
        {menu && !menu.more && <div className="editor-popup" aria-label="Editing options" style={menuPosition}>
          {availableRecent.length>0 && <><span className="menu-heading">Recently used</span>{availableRecent.map(menuCommand)}</>}
          <span className="menu-heading">General options</span>
          {bindingKey && <B onClick={openRename}>Change variable…</B>}
          {['Bold','Italic','Underline','Left','Center','Right','Insert table'].map(menuCommand)}
          <button type="button" className="menu-next" onMouseDown={e=>e.preventDefault()} onClick={()=>setMenu({...menu,more:true})}>More <span aria-hidden="true">›</span></button>
        </div>}
        <div ref={toolbar} className={'toolbar'+(menu?.more?' context-tools':'')}
          style={menu?.more?menuPosition:undefined}
          onClick={e=>{
            const button=(e.target as Element).closest('button');
            const label=button && !button.hasAttribute('data-menu-nav') && commandKey(button);
            if(label){setRecent(old=>[label,...old.filter(v=>v!==label)].slice(0,5));setMenu(null)}
          }}>
          {menu?.more && <><button type="button" data-menu-nav="" className="menu-back" onMouseDown={e=>e.preventDefault()} onClick={()=>setMenu({...menu,more:false})}>‹ Back</button><span className="menu-heading">Text and headings</span></>}
          <B onClick={() => chain().toggleBold().run()} active={editor.isActive('bold')} title="Bold"><strong>{menu?.more?'Bold':'B'}</strong></B>
          <B onClick={() => chain().toggleItalic().run()} active={editor.isActive('italic')} title="Italic"><em>{menu?.more?'Italic':'I'}</em></B>
          <B onClick={() => chain().toggleHeading({ level: 1 }).run()} active={editor.isActive('heading', { level: 1 })}>H1</B>
          <B onClick={() => chain().toggleHeading({ level: 2 }).run()} active={editor.isActive('heading', { level: 2 })}>H2</B>
          <B onClick={() => chain().toggleHeading({ level: 3 }).run()} active={editor.isActive('heading', { level: 3 })}>H3</B>
          <B onClick={() => chain().toggleBulletList().run()} active={editor.isActive('bulletList')}>• List</B>
          <span className="sep" />
          <TextTools key={part} editor={editor} />
          {singleCell && tableType === 'table' && <CellTextTools css={singleCell.node.attrs.style ?? ''}
            update={style => setAttribute(singleCell.pos, 'style', style)} />}
          {menu?.more && <span className="menu-heading">Tables</span>}
          <details className="tool-menu"><summary>Table{table && ' ('+tableName+')'}</summary><div>
          <B onClick={() => {
            if(toolbar.current) for(const details of toolbar.current.querySelectorAll('details[open]'))details.removeAttribute('open');
            setField(null);setLayoutTool('table');
          }}>Insert table</B>
          <B disabled={!table} onClick={()=>table && chain().setNodeSelection(table.pos).run()}>Select whole table</B>
          <B disabled={!hasTable} onClick={() => tableType === 'table' ? chain().toggleHeaderRow().run() : chain().updateAttributes(tableType,{withHeader:editor.getAttributes(tableType).withHeader === false}).run()}>Toggle header row</B>
          {table && tableType === 'dynamicMatrixTable' && <label>
            <input type="checkbox" checked={table.node.attrs.useDefaultHeaderStyle !== false}
              onChange={e => setAttribute(table.pos,'useDefaultHeaderStyle',e.target.checked)} />
            Use default header style
          </label>}
          <label>Table borders<select disabled={!table} value={table?.node.attrs.borders ?? ''} onChange={e => table && setAttribute(table.pos,'borders',e.target.value || null)}>
            <option value="">Section default</option><option value="visible">Show</option><option value="hidden">Hide</option>
          </select></label>
          <label>Vertical alignment<select disabled={!table}
            value={(selection instanceof CellSelection ? selection.$anchorCell.nodeAfter : (cell ?? table)?.node)?.attrs.verticalAlign ?? ''} onChange={e=>{
              const value=e.target.value || null;
              if (table && tableType==='dynamicMatrixTable') setAttribute(table.pos,'verticalAlign',value);
              else if (table && selection instanceof NodeSelection && selection.node.type.name==='table') {
                const tr=editor.state.tr;
                table.node.descendants((n,p)=>{
                  if(n.type.name==='table') return false;
                  if(['tableCell','tableHeader'].includes(n.type.name)) tr.setNodeAttribute(table.pos+1+p,'verticalAlign',value);
                });
                editor.view.dispatch(tr);
              } else chain().setCellAttribute('verticalAlign',value).run();
            }}>
            <option value="">Default</option><option value="top">Top</option><option value="middle">Center</option><option value="bottom">Bottom</option>
          </select></label>
          <B onClick={() => chain().addRowAfter().run()}>Add row</B>
          <B onClick={() => chain().addColumnAfter().run()}>Add column</B>
          <B onClick={() => chain().deleteRow().run()}>Delete row</B>
          <B onClick={() => chain().deleteColumn().run()}>Delete column</B>
          <B onClick={() => chain().deleteTable().run()}>Delete table</B>
          <B onClick={() => chain().mergeCells().run()} disabled={!editor.can().mergeCells()} title="Drag across cells to select them, then merge">Merge cells</B>
          {cell && <B onClick={()=>{
            const anchor=editor.state.doc.resolve(cell.pos);
            editor.view.dispatch(editor.state.tr.setSelection(CellSelection.rowSelection(anchor)));
          }}>Select row cells</B>}
          {cell && <B onClick={()=>{
            const anchor=editor.state.doc.resolve(cell.pos);
            editor.view.dispatch(editor.state.tr.setSelection(CellSelection.colSelection(anchor)));
          }}>Select column cells</B>}
          <B onClick={() => chain().splitCell().run()} disabled={!editor.can().splitCell()} title="Cursor in a merged cell: split it back">Split cell</B>
          <B onClick={setRepeat} active={!!editor.getAttributes('tableRow').repeatKey} title="Cursor in a row: repeat it per API item">Repeat row</B></div></details>
          <span className="sep" />
          {menu?.more && <span className="menu-heading">Insert</span>}
          <B onClick={() => openField('variable')}>{'{{ }} Variable'}</B>
          {bindingKey && <B onClick={openRename}>Change variable…</B>}
          {undoRenames.current.length>0 && <button type="button" ref={undoButton}
            disabled={!undoRenames.current.at(-1)?.ready(dataText)}
            onClick={()=>{const change=undoRenames.current.at(-1);if(change?.ready(dataText)){undoRenames.current.pop();change.undo();notify('Variable change undone',false)}}}>Undo variable change</button>}
          <B onClick={() => openField('matrix')}>Dynamic table</B>
          <B onClick={()=>{
            editedRule.current=selection instanceof NodeSelection && selection.node.type.name==='horizontalRule'?selection.node:null;
            setField(null);setLayoutTool('rule');
          }}>{editor.isActive('horizontalRule')?'Format horizontal line':'Horizontal line'}</B>
          <details className="tool-menu"><summary>Add image</summary><div onClick={e=>{
            if ((e.target as Element).closest('button')) e.currentTarget.closest('details')!.open=false;
          }}>
          <B onClick={() => openField('url')}>Remote image URL</B>
          <B onClick={() => openField('image')}>Dynamic image variable</B>
          <ImageUploadButton editor={editor} />
          </div></details>
          {selection instanceof NodeSelection && selection.node.type.name==='image' && /^https?:\/\//i.test(selection.node.attrs.src) &&
            <B onClick={()=>{
              editImage.current=selection.node;
              setLayoutTool(null);
              setField('editUrl');
              setFieldValue(selection.node.attrs.src);
            }}>Change image URL</B>}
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
          {menu?.more && <span className="menu-heading">Paragraph and layout</span>}
          <details className="tool-menu"><summary>Spacing</summary><div>
            {part==='header' && <label>Space between header and body (mm)<input type="number" min="0" max="50" step="any" value={page.headerGapMm ?? 0}
              onChange={e=>{if(e.target.validity.valid)updatePage('headerGapMm',e.target.valueAsNumber || 0)}}/></label>}
            {paragraph && <>
              <label>Line height<select value={paragraph.node.attrs.lineHeight ?? ''} onChange={e=>setAttribute(paragraph.pos,'lineHeight',Number(e.target.value)||null)}>
                <option value="">Default</option>{[1,1.15,1.25,1.5,2].map(v=><option key={v}>{v}</option>)}
              </select></label>
              <label><input type="checkbox" checked={!!paragraph.node.attrs.compact} onChange={e=>setAttribute(paragraph.pos,'compact',e.target.checked)}/>Remove paragraph or heading margins</label>
            </>}
            {spacingControl('Before block', previousPos ?? blockPos, previousPos === null ? 'gapBefore' : 'gapAfter')}
            {previousPos === null && table && <B onClick={()=>chain().insertContentAt(0,{type:'paragraph'}).setTextSelection(1).run()}>Insert paragraph above table</B>}
            {spacingControl('After block', blockPos)}
          </div></details>
          <details className="tool-menu"><summary>Borders</summary><div>
            <label><input type="checkbox" checked={editor.isActive('textBorder')} disabled={!editor.can().toggleMark('textBorder')}
              onChange={() => { chain().toggleMark('textBorder').run(); layoutVersion.current++; setPdfUrl(null); }} />Text or variable</label>
            {borderTargets.filter(({node}) => 'elementBorder' in node.attrs).map(({node,pos}) =>
              <label key={pos}><input type="checkbox" checked={!!node.attrs.elementBorder} onChange={e => {
                editor.view.dispatch(editor.state.tr.setNodeAttribute(pos,'elementBorder',e.target.checked));
                layoutVersion.current++;
                setPdfUrl(null);
              }} />{node.type.name.replace(/([A-Z])/g,' $1')}</label>)}
            <label><input type="checkbox" checked={!!page.bodyBorder} onChange={e => updatePage('bodyBorder',e.target.checked)} />Whole body (every page)</label>
          </div></details>
          <B onClick={() => align('left')} active={isAligned('left')}>Left</B>
          <B onClick={() => align('center')} active={isAligned('center')}>Center</B>
          <B onClick={() => align('right')} active={isAligned('right')}>Right</B>
        </div>
        {target && <div className="insert-field">
          {!selection.empty && editor.can().setMark('textPadding') && <label>Selected text or variable padding<select value={editor.getAttributes('textPadding').px ?? ''} onChange={e=>{
            if (e.target.value === '') chain().unsetMark('textPadding').run();
            else chain().setMark('textPadding',{px:Number(e.target.value)}).run();
            layoutVersion.current++;
            setPdfUrl(null);
          }}><option value="">Default</option>{GAP_SIZES.map(px=><option key={px} value={px}>{px} px</option>)}</select></label>}
          <label>Selected element<select value={choiceKey(target.pos)} onChange={e=>setElementChoice(e.target.value)}>
            {elements.map(({node,pos})=><option key={pos} value={choiceKey(pos)}>{node.type.name.replace(/([A-Z])/g,' $1')}</option>)}
          </select></label>
          <label><input type="checkbox" checked={!!target.node.attrs.elementBorder} onChange={e=>formatElement('elementBorder',e.target.checked)}/>Border</label>
          <label>Inner padding<select value={target.node.attrs.elementPadding ?? ''} onChange={e=>formatElement('elementPadding',e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">Default</option>{GAP_SIZES.map(px=><option value={px} key={px}>{px} px</option>)}
          </select></label>
        </div>}
        {layoutTool==='table' && <TablePicker initialHeader={withHeader} cancel={()=>setLayoutTool(null)} insert={(rows,cols,header)=>{
          if(chain().insertTable({rows,cols,withHeaderRow:header}).run()){setWithHeader(header);setLayoutTool(null)}
          else notify('A table cannot be inserted at this position.');
        }}/>}
        {layoutTool==='rule' && <RuleForm key={editedRule.current?'edit':'insert'} attrs={editedRule.current?.attrs ?? {}} cancel={()=>setLayoutTool(null)} apply={attrs=>{
          if(editedRule.current && (!(selection instanceof NodeSelection) || selection.node!==editedRule.current)){
            notify('Select the line again to format it.');setLayoutTool(null);return;
          }
          const ok=editedRule.current?chain().updateAttributes('horizontalRule',attrs).run():chain().insertContent({type:'horizontalRule',attrs}).run();
          if(ok)setLayoutTool(null);else notify('A horizontal line cannot be placed here.');
        }}/>}
        {rename && <dialog ref={renameDialog} aria-label="Change variable" onCancel={()=>setRename(null)}>
          <form onSubmit={e=>{e.preventDefault();applyRename()}}>
            <h2>Change variable</h2><p>Current key: <code>{bindingKey}</code></p>
            <label>New key<input autoFocus value={rename.name} onFocus={e=>e.target.select()} onChange={e=>setRename({...rename,name:e.target.value})}/></label>
            <label>Apply to<select value={rename.all?'all':'one'} onChange={e=>setRename({...rename,all:e.target.value==='all'})}>
              <option value="one">Change this occurrence</option><option value="all">Rename everywhere in this template</option>
            </select></label>
            <p aria-live="polite">{renameError || (plan && (plan.changes.length+' reference(s) will change.'))}</p>
            <button type="button" onClick={()=>setRename(null)}>Cancel</button> <button className="primary" disabled={!plan}>Apply</button>
          </form>
        </dialog>}
        {field && <form className="insert-field" onSubmit={e => {e.preventDefault(); insertField();}}>
          <label>{{variable:'Variable key',matrix:'Table data key',repeat:'Row array key',url:'Image URL',editUrl:'Change image URL',image:'Image URL variable'}[field]}
            <input autoFocus key={field} required type={field==='editUrl'?'url':'text'}
              pattern={field === 'editUrl' ? '[Hh][Tt][Tt][Pp][Ss]?://.+' : field === 'url' ? undefined : SAFE_KEY_REGEX.source}
              placeholder={{variable:'customer.name',matrix:'table',repeat:'items',url:'https://example.com/logo.png',editUrl:'https://example.com/logo.png',image:'company.logoUrl'}[field]}
              value={fieldValue} onChange={e => setFieldValue(e.target.value)} /></label>
          {field === 'matrix' && <label><input type="checkbox" checked={withHeader} onChange={e => setWithHeader(e.target.checked)} /> Include header</label>}
          <button type="submit">Apply</button><button type="button" onClick={() => setField(null)}>Cancel</button>
        </form>}
        <div className="paper-viewport" style={{maxWidth:sheet[0]+'mm'}}>
          <div data-part={part} className={'paper-sheet' + (showMargins ? ' show-guides' : '')} style={{
            aspectRatio:sheet.join(' / '),
            ...Object.fromEntries(Object.entries(margins).map(([side, mm]) => ['--margin-'+side, ((mm+frameInset)*100/sheet[0])+'cqw'])),
            ...(frame && part==='header' ? {paddingTop:frameInset*100/sheet[0]+'cqw'} : {}),
            ...(frame && part==='footer' ? {paddingBottom:frameInset*100/sheet[0]+'cqw'} : {})
          }}>
            {frame && <span aria-hidden="true" style={{position:'absolute',pointerEvents:'none',inset:frame.marginMm*100/sheet[0]+'cqw',border:frame.widthPt+'pt solid black'}} />}
            <SampleContext.Provider value={sample}><EditorContent editor={editor} className="page" onContextMenu={e=>{
              if(entry.canEdit===false)return;
              e.preventDefault();
              const hit=editor.view.posAtCoords({left:e.clientX,top:e.clientY});
              if(hit && hit.inside>=0 && ['variableChip','dynamicMatrixTable'].includes(editor.state.doc.nodeAt(hit.inside)?.type.name ?? '')){
                editor.commands.setNodeSelection(hit.inside);
              }else if(hit && (hit.pos<editor.state.selection.from || hit.pos>editor.state.selection.to)){
                const atom=hit.inside>=0 && editor.state.doc.nodeAt(hit.inside);
                if(atom && atom.isAtom && !atom.isText)editor.commands.setNodeSelection(hit.inside);
                else editor.commands.setTextSelection(hit.pos);
              }
              setMenu({x:Math.max(4,Math.min(e.clientX,window.innerWidth-248)),y:Math.max(4,Math.min(e.clientY,window.innerHeight-448)),more:false});
            }} data-element-border={part === 'body' && page.bodyBorder ? '' : undefined} /></SampleContext.Provider>
          </div>
        </div>
        <details className="settings"><summary>Page layout</summary><div className="settings-grid">
        <label><input type="checkbox" checked={!!frame} onChange={e=>updatePage('pageFrame',e.target.checked ? {marginMm:5,paddingMm:3,widthPt:1} : undefined)}/>Full page border</label>
        {frame && (['marginMm','paddingMm','widthPt'] as const).map(key=><label key={key}>
          {{marginMm:'Outside margin (mm)',paddingMm:'Inside padding (mm)',widthPt:'Border width (pt)'}[key]}
          <input type="number" min={key==='widthPt'?0.5:0} max={key==='widthPt'?4:20} step="0.5" value={frame[key]} onChange={e=>{
            if (Number.isFinite(e.target.valueAsNumber) && e.target.validity.valid) updatePage('pageFrame',{...frame,[key]:e.target.valueAsNumber});
          }}/></label>)}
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
        <details className="settings" onToggle={e => { if (e.currentTarget.open) setLoadSampleEditor(true); }}>
          <summary>Sample data</summary>
          {loadSampleEditor && <Suspense fallback={<p>Loading JSON editor…</p>}>
            <SamplePayloadEditor value={dataText} onChange={setDataText} readOnly={entry.canEdit === false} />
          </Suspense>}
        </details>

        {!session.companyWorkspace && session.role === 'master_admin' && <details className="settings"><summary>Assigned users</summary>
          {assignments.map((a, i) => <div className="assignment" key={i}>
            {(['appId','companyId','userId'] as const).map(k => <label key={k}>{k}<input value={a[k]} onChange={e =>
              setAssignments(assignments.map((row,j) => j === i ? {...row,[k]:e.target.value} : row))}/></label>)}
            <button onClick={() => setAssignments(assignments.filter((_,j) => j !== i))}>Remove</button></div>)}
          <button onClick={() => setAssignments([...assignments,{ appId:session.appId,companyId:session.companyId,userId:'' }])}>Assign user</button>
        </details>}
        <button ref={saveButton} className="primary" disabled={status.kind === 'busy' || entry.canEdit===false} onClick={save}>Save template</button>
        </fieldset>
        {toast && <div className="editor-toast" role={toast.error?'alert':'status'}>
          <span>{toast.text}</span><button type="button" aria-label="Dismiss notification" onClick={()=>setToast(null)}>×</button>
        </div>}
      </section>
      {pane==='both' && <PaneDivider size={editorShare} resize={setEditorShare}/>}
      <section className="right" hidden={pane==='editor'}>
        <header className="preview-bar"><h2>PDF preview</h2><button onClick={()=>setPane(pane==='both'?'editor':'both')}>{pane==='both'?'Hide preview':'Show editor'}</button><button ref={previewButton} type="button" className="secondary" onClick={preview} disabled={status.kind === 'busy'}>
          {status.kind === 'busy' ? 'Generating...' : 'Preview PDF'}
        </button></header>
        {pdfUrl ? <iframe title="PDF preview" src={pdfUrl} /> : <p className="hint">Click Preview PDF to render the current layout.</p>}
      </section>
    </div>
  );
}
