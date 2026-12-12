import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const GAP_SIZES = [0, 2, 4, 8, 12, 16, 24, 32, 48, 64];
export const GAP_CSS = GAP_SIZES.map(px =>
  '[data-gap-after="' + px + '"]{margin-bottom:' + px + 'px!important}'
).join('') + '[data-gap-after]+*{margin-top:0!important}.tableWrapper[data-gap-after]>table{margin-bottom:0!important}';

export const BlockSpacing = Extension.create({
  name: 'blockSpacing',
  addGlobalAttributes() {
    return [{ types: ['paragraph','heading','table','image','dynamicMatrixTable','bulletList','orderedList','blockquote','codeBlock','horizontalRule'],
      attributes: { gapAfter: { default: null,
        parseHTML: el => el.hasAttribute('data-gap-after') ? Number(el.getAttribute('data-gap-after')) : null,
        renderHTML: attrs => GAP_SIZES.includes(attrs.gapAfter) ? { 'data-gap-after': attrs.gapAfter } : {}
      } }
    }];
  },
  addProseMirrorPlugins() {
    // Resizable tables have an editor-only wrapper. Apply the gap to its outer DOM.
    return [new Plugin({props: {decorations(state) {
      const decorations: Decoration[] = [];
      state.doc.forEach((node, pos) => {
        if (node.type.name === 'table' && GAP_SIZES.includes(node.attrs.gapAfter)) {
          decorations.push(Decoration.node(pos, pos + node.nodeSize, {'data-gap-after': String(node.attrs.gapAfter)}));
        }
      });
      return DecorationSet.create(state.doc, decorations);
    }}})];
  }
});
