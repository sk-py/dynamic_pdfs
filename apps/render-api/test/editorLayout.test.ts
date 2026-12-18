// @vitest-environment happy-dom
import { Editor } from '@tiptap/core';
import { createExtensions } from '@pdf-templates/schema';
import { expect, it } from 'vitest';
import { addSampleVariable } from '../../editor/src/sampleData';

it('adds matrix scaffolding without replacing existing or manually edited data',()=>{
  const seeded=addSampleVariable('{"job":"42"}','service.parts',true);
  expect(JSON.parse(seeded)).toEqual({job:'42',service:{parts:{rows:[],columns:[{key:'',value:''}]}}});
  const legacy='{"service.parts":{"rows":[{"name":"Existing"}]}}';
  expect(addSampleVariable(legacy,'service.parts',true)).toBe(legacy);
  expect(()=>addSampleVariable('{"service":1}','service.parts',true)).toThrow(/blocks the path/);
  expect(addSampleVariable(seeded,'service.parts',true)).toBe(seeded);
});

it('selects a saved table, changes its borders, merges cells and keeps row and cell formatting',()=>{
  const editor=new Editor({extensions:createExtensions({resizableTables:true})});
  try {
    editor.commands.insertTable({rows:2,cols:2,withHeaderRow:false});
    editor.commands.setContent(editor.getJSON());
    let tablePos=0;
    editor.state.doc.descendants((node,pos)=>{if(node.type.name==='table') tablePos=pos;});
    editor.commands.setNodeSelection(tablePos);
    expect(editor.isActive('table')).toBe(true);
    editor.view.dispatch(editor.state.tr.setNodeAttribute(tablePos,'borders','hidden'));
    const first=tablePos+2;
    const second=first+editor.state.doc.nodeAt(first)!.nodeSize;
    editor.commands.setCellSelection({anchorCell:first,headCell:second});
    expect(editor.commands.mergeCells()).toBe(true);
    editor.commands.setCellAttribute('verticalAlign','middle');
    editor.view.dispatch(editor.state.tr.setNodeAttribute(tablePos+1,'rowHeight',64));
    editor.commands.setContent(editor.getJSON());
    expect(editor.getHTML()).toContain('data-row-height="64"');
    expect(editor.getHTML()).toMatch(/vertical-align:\s*middle/);
    expect(editor.getHTML()).toContain('colspan="2"');
    expect(editor.view.dom.querySelectorAll('.row-resize-handle')).toHaveLength(2);
  } finally {editor.destroy();}
});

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
