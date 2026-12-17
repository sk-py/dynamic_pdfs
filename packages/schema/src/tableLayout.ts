import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const TableLayout = Extension.create({
  name:'tableLayout',
  addGlobalAttributes() {
    return [
      {types:['tableRow'],attributes:{rowHeight:{default:null,
        parseHTML:el=>Number(el.dataset.rowHeight)||null,
        renderHTML:a=>Number.isInteger(a.rowHeight) && a.rowHeight>0 && a.rowHeight<=1200
          ? {'data-row-height':a.rowHeight,style:`height:${a.rowHeight}px`} : {}}}},
      {types:['tableCell','tableHeader','dynamicMatrixTable'],attributes:{verticalAlign:{default:null,
        parseHTML:el=>el.style.verticalAlign || null,
        renderHTML:a=>['top','middle','bottom'].includes(a.verticalAlign) ? {style:'vertical-align:'+a.verticalAlign} : {}}}},
      {types:['paragraph','heading'],attributes:{
        lineHeight:{default:null,parseHTML:el=>Number(el.style.lineHeight)||null,
          renderHTML:a=>[1,1.15,1.25,1.5,2].includes(a.lineHeight) ? {style:'line-height:'+a.lineHeight} : {}},
        compact:{default:false,parseHTML:el=>el.hasAttribute('data-compact'),
          renderHTML:a=>a.compact===true ? {'data-compact':'',style:'margin-top:0;margin-bottom:0'} : {}}
      }}
    ];
  }
});

export const RowResize = Extension.create({
  name:'rowResize',
  addProseMirrorPlugins() {
    return [new Plugin({props:{decorations:state=>{
      if (!this.editor.isEditable) return null;
      const handles:Decoration[] = [];
      const {selection}=state;
      const isTable=(name:string)=>name==='table' || name==='dynamicMatrixTable';
      let selectedPos:number | undefined;
      if (selection instanceof NodeSelection && isTable(selection.node.type.name)) selectedPos=selection.from;
      else for (let depth=selection.$from.depth;depth>0;depth--) {
        if (isTable(selection.$from.node(depth).type.name)) {
          selectedPos=selection.$from.before(depth);
          break;
        }
      }
      if (selectedPos!==undefined) {
        const size=state.doc.nodeAt(selectedPos)!.nodeSize;
        handles.push(Decoration.node(selectedPos,selectedPos+size,{class:'editor-selected-table'}));
      }
      state.doc.descendants((row,pos)=>{
        if (row.type.name!=='tableRow' || !row.lastChild) return;
        const cell = row.lastChild;
        handles.push(Decoration.widget(pos+row.nodeSize-2,(view,getPos)=>{
          const handle=document.createElement('span');
          handle.className='row-resize-handle';
          handle.title='Drag to resize row';
          handle.onpointerdown=e=>{
            const tr=handle.closest('tr');
            if (!tr || !view.editable) return;
            e.preventDefault();
            e.stopPropagation();
            const start=e.clientY, height=tr.getBoundingClientRect().height, original=tr.style.height;
            const size=(y:number)=>Math.min(1200,Math.max(1,Math.round(height+y-start)));
            handle.setPointerCapture(e.pointerId);
            handle.onpointermove=move=>{tr.style.height=size(move.clientY)+'px';};
            handle.onlostpointercapture=()=>{
              tr.style.height=original;
              handle.onpointermove=null;
              handle.onpointerup=null;
            };
            handle.onpointerup=end=>{
              const p=getPos();
              if (p===undefined) return;
              const resolved=view.state.doc.resolve(p);
              for(let d=resolved.depth;d>0;d--) if(resolved.node(d).type.name==='tableRow'){
                tr.style.height=original;
                handle.onlostpointercapture=null;
                handle.onpointermove=null;
                view.dispatch(view.state.tr.setNodeAttribute(resolved.before(d),'rowHeight',size(end.clientY)));
                break;
              }
            };
          };
          return handle;
        },{key:'resize-'+cell.type.name,stopEvent:()=>true,ignoreSelection:true}));
      });
      return DecorationSet.create(state.doc,handles);
    }}})];
  }
});
