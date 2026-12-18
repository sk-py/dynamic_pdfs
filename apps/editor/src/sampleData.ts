function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function addSampleVariable(text: string, key: string, matrix = false): string {
  const sample: unknown = JSON.parse(text);
  if (!isObject(sample)) throw new Error('Sample data must be a JSON object.');
  let parent = sample;
  // Keep previously saved literal keys usable without shadowing their data.
  if (matrix && Object.hasOwn(sample,key)) return text;
  const path = key.split('.');
  for (const [index, field] of path.entries()) {
    const last = index === path.length - 1;
    if (!Object.hasOwn(parent, field)) {
      // Define an own JSON field even for names such as "__proto__".
      Object.defineProperty(parent, field, {
        value: last ? (matrix ? {rows:[],columns:[{key:'',value:''}]} : '') : {}, enumerable: true, writable: true, configurable: true
      });
      if (last) return JSON.stringify(sample, null, 2);
    }
    if (last) return text;
    const child = parent[field];
    if (!isObject(child)) throw new Error('An existing sample value blocks the path to ' + key + '.');
    parent = child;
  }
  return text;
}
