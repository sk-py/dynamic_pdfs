import { Extension, Mark } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const GAP_SIZES = [0, 2, 4, 8, 12, 16, 24, 32, 48, 64];
export const ELEMENT_BORDER_CSS = '[data-element-border]{outline:1px solid #222;outline-offset:-1px}table[data-element-padding]{border-collapse:separate;border-spacing:0}.tableWrapper[data-element-padding]>table[data-element-padding]{padding:0!important}' +
  GAP_SIZES.map(px => `[data-element-padding="${px}"],tr[data-element-padding="${px}"]>:is(td,th):not([data-element-padding]){padding:${px}px!important}`).join('');
export const TextBorder = Mark.create({
  name:'textBorder',
  parseHTML:() => [{tag:'span[data-text-border]'}],
  renderHTML:() => ['span',{'data-text-border':'','data-element-border':''},0],
});
export const TextPadding = Mark.create({
  name:'textPadding',
  addAttributes:()=>({px:{default:0,parseHTML:el=>Number(el.dataset.elementPadding),
    renderHTML:attrs=>GAP_SIZES.includes(attrs.px) ? {'data-element-padding':attrs.px} : {}}}),
  parseHTML:()=>[{tag:'span[data-element-padding]'}],
  renderHTML:({HTMLAttributes})=>['span',HTMLAttributes,0],
});
export const TABLE_BORDER_CSS = ['hidden','visible'].map(mode =>
  `:is(table[data-borders="${mode}"],.tableWrapper[data-borders="${mode}"]>table)>:is(tbody,thead,tfoot)>tr>:is(th,td){border:${mode === 'hidden' ? '0' : '1px solid #9ca3af'}!important}`
).join('');
export const GAP_CSS = GAP_SIZES.map(px =>
  '[data-gap-before="' + px + '"]{margin-top:' + px + 'px!important}' +
  '[data-gap-after="' + px + '"]{margin-bottom:' + px + 'px!important}'
).join('') + '[data-gap-after]+*{margin-top:0!important}.tableWrapper[data-gap-after]>table{margin-bottom:0!important}';

export const BlockSpacing = Extension.create({
  name: 'blockSpacing',
  addGlobalAttributes() {
    return [{ types: ['paragraph','heading','table','image','dynamicMatrixTable','bulletList','orderedList','blockquote','codeBlock','horizontalRule'],
      attributes: { gapAfter: { default: null,
        parseHTML: el => el.hasAttribute('data-gap-after') ? Number(el.getAttribute('data-gap-after')) : null,
        renderHTML: attrs => GAP_SIZES.includes(attrs.gapAfter) ? { 'data-gap-after': attrs.gapAfter } : {}
      }, gapBefore:{default:null,
        parseHTML:el=>el.hasAttribute('data-gap-before') ? Number(el.getAttribute('data-gap-before')) : null,
        renderHTML:attrs=>GAP_SIZES.includes(attrs.gapBefore) ? {'data-gap-before':attrs.gapBefore} : {}
      } }
    }, { types:['table','dynamicMatrixTable'], attributes:{
      borders:{ default:null, parseHTML:el=>el.getAttribute('data-borders'),
        renderHTML:attrs=>['hidden','visible'].includes(attrs.borders) ? {'data-borders':attrs.borders} : {} }
    }}, { types:['paragraph','heading','image','table','tableRow','tableHeader','tableCell','dynamicMatrixTable','bulletList','orderedList','listItem','blockquote','codeBlock','horizontalRule'],
      attributes:{elementBorder:{default:false, parseHTML:el=>el.hasAttribute('data-element-border'),
        renderHTML:attrs=>attrs.elementBorder === true ? {'data-element-border':''} : {}},
        elementPadding:{default:null,parseHTML:el=>el.hasAttribute('data-element-padding') ? Number(el.dataset.elementPadding) : null,
          renderHTML:attrs=>GAP_SIZES.includes(attrs.elementPadding) ? {'data-element-padding':attrs.elementPadding} : {}}}
    }];
  },
  addProseMirrorPlugins() {
    // Resizable tables have an editor-only wrapper. Apply the gap to its outer DOM.
    return [new Plugin({props: {decorations(state) {
      const decorations: Decoration[] = [];
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'table') {
          const attrs:Record<string,string> = {};
          if (node.attrs.elementBorder) attrs['data-element-border'] = '';
          if (GAP_SIZES.includes(node.attrs.elementPadding)) attrs['data-element-padding'] = String(node.attrs.elementPadding);
          if (GAP_SIZES.includes(node.attrs.gapAfter)) attrs['data-gap-after'] = String(node.attrs.gapAfter);
          if (GAP_SIZES.includes(node.attrs.gapBefore)) attrs['data-gap-before'] = String(node.attrs.gapBefore);
          if (node.attrs.borders) attrs['data-borders'] = node.attrs.borders;
          if (Object.keys(attrs).length) decorations.push(Decoration.node(pos, pos + node.nodeSize, attrs));
        }
      });
      return DecorationSet.create(state.doc, decorations);
    }}})];
  }
});
