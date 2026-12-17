export const DEFAULT_MARGINS_MM = { top: 25, right: 15, bottom: 25, left: 15 };

export type JSONNode = {
  type: string;
  attrs?: Record<string, any>;
  content?: JSONNode[];
  marks?: any[];
  text?: string;
};

export const DEFAULT_WATERMARK = { opacity: 22, tilt: -32, size: 52, color: '#3c3c3c' };

export type PageSettings = {
  headerGapMm?: number;
  bodyBorder?: boolean;
  pageFrame?: { marginMm:number; paddingMm:number; widthPt:number };
  repeatHeader?: boolean;
  repeatFooter?: boolean;
  numbering?: 'off' | 'number' | 'page' | 'pageNo' | 'total';
  numberPosition?: 'header' | 'footer';
  numberAlign?: 'left' | 'center' | 'right';
  watermark?: string;
  watermarkStyle?: Partial<typeof DEFAULT_WATERMARK>;
  size?: 'A4' | 'Letter';
  orientation?: 'portrait' | 'landscape';
  /** Page margins in millimetres. Leave room for header/footer. */
  marginsMm?: { top: number; right: number; bottom: number; left: number };
};

/** What you store in your database for one template. */
export type TemplateDef = {
  body: JSONNode;
  header?: JSONNode;
  footer?: JSONNode;
  page?: PageSettings;
};
