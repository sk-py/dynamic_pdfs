import { Node, mergeAttributes } from '@tiptap/core';

type AnyNode = Node<any, any>;

/** Inline placeholder: {{key}}. Replaced with text on the server. */
export const VariableChip = Node.create({
  name: 'variableChip',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-variable') ?? '',
        renderHTML: (attrs) => ({ 'data-variable': attrs.key }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'span[data-variable]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'variable-chip' }), `{{${node.attrs.key}}}`];
  },
});

/** Block placeholder for a table whose columns AND rows both come from the API. Expanded on the server. */
export const DynamicMatrixTable = Node.create({
  name: 'dynamicMatrixTable',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      dataKey: {
        default: 'matrix',
        parseHTML: (el) => el.getAttribute('data-matrix-table') ?? 'matrix',
        renderHTML: (a) => ({ 'data-matrix-table': a.dataKey }),
      },
      headerBg: {
        default: '#f1f5f9',
        parseHTML: (el) => el.getAttribute('data-header-bg') ?? '#f1f5f9',
        renderHTML: (a) => ({ 'data-header-bg': a.headerBg }),
      },
      withHeader: {
        default: true,
        parseHTML: el => el.getAttribute('data-with-header') !== 'false',
        renderHTML: attrs => attrs.withHeader === false ? {'data-with-header':'false'} : {},
      },
      useDefaultHeaderStyle: {
        default: true,
        parseHTML: el => el.getAttribute('data-default-header-style') !== 'false',
        renderHTML: attrs => attrs.useDefaultHeaderStyle === false ? {'data-default-header-style':'false'} : {},
      },
      fontSize: {
        default: '12px',
        parseHTML: (el) => el.getAttribute('data-font-size') ?? '12px',
        renderHTML: (a) => ({ 'data-font-size': a.fontSize }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-matrix-table]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'matrix-block' }), `Dynamic table: ${node.attrs.dataKey}`];
  },
});

/** Adds `repeatKey` to a table row: the row is cloned once per item of data[repeatKey]. */
export function withRepeatKey<T extends AnyNode>(base: T): T {
  return base.extend({
    addAttributes() {
      return {
        ...(this as any).parent?.(),
        repeatKey: {
          default: null,
          parseHTML: (el: HTMLElement) => el.getAttribute('data-repeat-key'),
          renderHTML: (attrs: Record<string, any>) => (attrs.repeatKey ? { 'data-repeat-key': attrs.repeatKey } : {}),
        },
      };
    },
  }) as T;
}

export type ImageAlign = 'left' | 'center' | 'right';
export type ImageSize = 'small' | 'medium' | 'large';

const IMAGE_ALIGN_STYLE: Record<ImageAlign, string> = {
  left: 'display: block; margin-left: 0; margin-right: auto;',
  center: 'display: block; margin-left: auto; margin-right: auto;',
  right: 'display: block; margin-left: auto; margin-right: 0;',
};

/** Preset widths in px (A4 content area is roughly 680px wide). Height is dropped so the aspect ratio holds. */
export const IMAGE_SIZE_WIDTHS: Record<ImageSize, number> = { small: 80, medium: 260, large: 480 };

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageLayout: {
      setImageSmall: () => ReturnType;
      setImageMedium: () => ReturnType;
      setImageLarge: () => ReturnType;
      setImageAlign: (align: ImageAlign) => ReturnType;
    };
  }
}

/** Adds `align` + size/align commands to the image node, rendered as block + auto margins so editor and PDF match. */
export function withImageLayout<T extends AnyNode>(base: T): T {
  return base.extend({
    addCommands() {
      const setSize = (size: ImageSize) => () => ({ commands }: any) =>
        commands.updateAttributes(this.name, { width: IMAGE_SIZE_WIDTHS[size], height: null });
      return {
        ...(this as any).parent?.(),
        setImageSmall: setSize('small'),
        setImageMedium: setSize('medium'),
        setImageLarge: setSize('large'),
        setImageAlign: (align: ImageAlign) => ({ commands }: any) => commands.updateAttributes(this.name, { align }),
      };
    },
    addAttributes() {
      return {
        ...(this as any).parent?.(),
        matrixHeight: {
          default: null,
          rendered: true,
          parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-matrix-height')) || null,
          renderHTML: (attrs: Record<string, any>) => {
            const height = attrs.matrixHeight;
            return Number.isInteger(height) && height >= 1 && height <= 1200
              ? { 'data-matrix-height': height, style: `height: ${height}px; object-fit: contain;` } : {};
          },
        },
        align: {
          default: null,
          parseHTML: (el: HTMLElement) => el.getAttribute('data-align'),
          renderHTML: (attrs: Record<string, any>) => {
            const style = IMAGE_ALIGN_STYLE[attrs.align as ImageAlign];
            return style ? { 'data-align': attrs.align, style } : {};
          },
        },
      };
    },
  }) as T;
}

/** Shared inline styles for editable cells and server-generated matrix cells. */
export function withCellStyle<T extends AnyNode>(base: T): T {
  return base.extend({
    addAttributes() {
      return {
        ...(this as any).parent?.(),
        style: {
          default: null,
          parseHTML: (el: HTMLElement) => el.getAttribute('style'),
          renderHTML: (attrs: Record<string, any>) => (attrs.style ? { style: attrs.style } : {}),
        },
      };
    },
  }) as T;
}
