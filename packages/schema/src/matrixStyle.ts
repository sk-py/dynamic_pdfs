import { SAFE_FONT_SIZE_REGEX, SAFE_HEX_COLOR_REGEX } from './keys';

export const matrixStyleOptions = {
  fontWeight: ['normal','bold','400','500','600','700'],
  fontStyle: ['normal','italic'],
  textDecoration: ['none','underline','line-through'],
  textAlign: ['left','center','right','justify'],
  verticalAlign: ['top','middle','bottom'],
  fontFamily: ['serif','sans-serif','monospace'],
};

export function matrixStyle(...sources: unknown[]): Record<string,string> {
  const result: Record<string,string> = {};
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const [key,raw] of Object.entries(source)) {
      const value = String(raw);
      const choices = Object.hasOwn(matrixStyleOptions,key)
        ? matrixStyleOptions[key as keyof typeof matrixStyleOptions] : undefined;
      if (choices?.includes(value) ||
          (['color','backgroundColor'].includes(key) && /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) ||
          (key === 'fontSize' && /^(?:[1-9]|[1-9]\d)px$/.test(value))) result[key] = value;
    }
  }
  return result;
}

export function matrixHeaderStyle(attrs: Record<string, any>, payloadDefault: unknown, cellStyle: unknown): Record<string,string> {
  const useDefaults = typeof payloadDefault === 'boolean' ? payloadDefault : attrs.useDefaultHeaderStyle !== false;
  const base: Record<string,string> = useDefaults ? {
    backgroundColor: SAFE_HEX_COLOR_REGEX.test(attrs.headerBg) ? attrs.headerBg : '#f1f5f9',
    fontSize: SAFE_FONT_SIZE_REGEX.test(attrs.fontSize) ? attrs.fontSize : '12px',
  } : { backgroundColor: 'transparent', fontWeight: 'inherit', fontSize: 'inherit', textAlign: 'inherit' };
  return { ...base, ...matrixStyle(cellStyle) };
}
