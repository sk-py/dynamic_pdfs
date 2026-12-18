// Whitelists. Everything that came from a stored template and ends up in output goes through these.
export const SAFE_KEY_REGEX = /^[a-zA-Z0-9_]+(\.[a-zA-Z0-9_]+)*$/;

/** Prefer the nested path, falling back to literal keys from older templates. */
export function matrixAtPath(root: Record<string, any> | null, key: string) {
  if (!root || !SAFE_KEY_REGEX.test(key)) return undefined;
  let value: any = root;
  for (const part of key.split('.')) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, part)) {
      return Object.hasOwn(root, key) ? root[key] : undefined;
    }
    value = value[part];
  }
  return value;
}
export const SAFE_HEX_COLOR_REGEX = /^#[0-9a-fA-F]{3,6}$/;
export const SAFE_FONT_SIZE_REGEX = /^(8|9|10|11|12|14|16|18)px$/;
export const IMAGE_LABEL_PLACEMENTS = [
  'top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right', 'top', 'bottom'
];
