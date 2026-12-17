import { BlockSpacing, TextBorder, TextPadding } from './spacing';
import { StarterKit } from '@tiptap/starter-kit';
import { Image } from '@tiptap/extension-image';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableCell } from '@tiptap/extension-table-cell';
import { DynamicMatrixTable, VariableChip, withCellStyle, withImageLayout, withRepeatKey } from './nodes';
import { TextAlign } from '@tiptap/extension-text-align';
import { TextStyle, FontFamily, FontSize, Color } from '@tiptap/extension-text-style';
import { Highlight } from '@tiptap/extension-highlight';
import { RowResize, TableLayout } from './tableLayout';
import { RuleStyle } from './ruleStyle';
import type { NodeViewRenderer } from '@tiptap/core';

/**
 * ONE schema for editor and backend. If a node/attribute isn't in here, ProseMirror silently drops it,
 * so editor and server must never define their own copies.
 */
export function createExtensions(opts: { resizableTables?: boolean; imageView?: NodeViewRenderer; matrixView?: NodeViewRenderer } = {}) {
  const image = withImageLayout(Image);
  return [
    StarterKit.configure({ link: { openOnClick: false } }),
    TextStyle, FontFamily, FontSize, Color,
    Highlight.configure({ multicolor: true }),
    BlockSpacing,
    TextBorder,
    TextPadding,
    opts.imageView ? image.extend({addNodeView: () => opts.imageView!}) : image,
    TableLayout,
    RuleStyle,
    ...(opts.resizableTables ? [RowResize] : []),
    Table.configure({ resizable: !!opts.resizableTables, allowTableNodeSelection:true }),
    withRepeatKey(TableRow),
    withCellStyle(TableHeader),
    withCellStyle(TableCell),
    VariableChip,
    opts.matrixView ? DynamicMatrixTable.extend({addNodeView:()=>opts.matrixView!}) : DynamicMatrixTable,
    TextAlign.configure({
    types: ['paragraph', 'heading'],
  }),
  ];
}
