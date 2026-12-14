// @vitest-environment happy-dom
import { Editor } from '@tiptap/core';
import { createExtensions } from '@pdf-templates/schema';
import { expect, it } from 'vitest';

it('keeps a resizable bound image inside a headerless layout table after reopening', () => {
  const editor = new Editor({extensions:createExtensions({resizableTables:true})});
  try {
    editor.commands.insertTable({rows:2,cols:2,withHeaderRow:false});
    editor.commands.updateAttributes('table',{borders:'hidden'});
    editor.commands.setImage({src:'{{company.logoUrl}}'});
    let imagePosition = -1;
    editor.state.doc.descendants((node,pos) => {
      if (node.type.name === 'image') imagePosition = pos;
    });
    editor.commands.setNodeSelection(imagePosition);
    editor.commands.setImageSmall();
    editor.commands.setContent(editor.getJSON());
    const cell = editor.view.dom.querySelector('td');
    expect(cell?.querySelector('img')?.getAttribute('width')).toBe('80');
    expect(cell?.querySelector('img')?.getAttribute('src')).toBe('{{company.logoUrl}}');
    expect(editor.view.dom.querySelector('th')).toBeNull();
    expect(editor.view.dom.querySelector('[data-borders="hidden"]')).toBeTruthy();
  } finally { editor.destroy(); }
});
