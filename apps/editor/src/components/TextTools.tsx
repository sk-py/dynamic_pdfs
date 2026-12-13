import { useState } from 'react';
import type { Editor } from '@tiptap/react';

export function TextTools({ editor }: { editor: Editor }) {
  const [url, setUrl] = useState('');
  const style = editor.getAttributes('textStyle');
  const chain = () => editor.chain().focus();
  return <details className="tool-menu" onToggle={event => {
    if (event.currentTarget.open) setUrl(editor.getAttributes('link').href ?? '');
  }}><summary>Text style</summary><div>
    <label>Font<select value={style.fontFamily ?? ''} onChange={e => e.target.value ? chain().setFontFamily(e.target.value).run() : chain().unsetFontFamily().run()}>
      <option value="">Document font</option><option value="serif">Serif</option><option value="sans-serif">Sans serif</option><option value="monospace">Monospace</option>
    </select></label>
    <label>Size<select value={style.fontSize ?? ''} onChange={e => e.target.value ? chain().setFontSize(e.target.value).run() : chain().unsetFontSize().run()}>
      <option value="">Document size</option>{[8,10,12,14,16,18,20,24,32,40,48].map(n => <option key={n} value={n+'px'}>{n} px</option>)}
    </select></label>
    <label>Text colour<input type="color" value={style.color ?? '#000000'} onChange={e => chain().setColor(e.target.value).run()} /></label>
    <button type="button" onClick={() => chain().unsetColor().run()}>Reset text colour</button>
    <label>Highlight<input type="color" value={editor.getAttributes('highlight').color ?? '#ffff00'} onChange={e => chain().setHighlight({color:e.target.value}).run()} /></label>
    <button type="button" onClick={() => chain().setHighlight({color:editor.getAttributes('highlight').color || '#ffff00'}).run()}>Apply highlight</button>
    <button type="button" onClick={() => chain().unsetHighlight().run()}>Remove highlight</button>
    <button type="button" aria-pressed={editor.isActive('underline')} onClick={() => chain().toggleUnderline().run()}>Underline</button>
    <button type="button" aria-pressed={editor.isActive('strike')} onClick={() => chain().toggleStrike().run()}>Strikethrough</button>
    <form onSubmit={e => {
      e.preventDefault();
      const href = url.trim();
      if (editor.state.selection.empty && !editor.isActive('link')) {
        chain().insertContent({type:'text', text:href, marks:[{type:'link', attrs:{href}}]}).run();
      } else chain().extendMarkRange('link').setLink({href}).run();
    }}>
      <label>Link URL<input type="url" required pattern="(https?://|mailto:).+" placeholder="https://example.com" value={url} onChange={e => setUrl(e.target.value)} /></label>
      <button type="submit">Apply link</button>
      <button type="button" onClick={() => chain().extendMarkRange('link').unsetLink().run()}>Remove link</button>
    </form>
  </div></details>;
}
