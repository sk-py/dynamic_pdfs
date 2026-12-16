import { load } from 'cheerio';
import { GotenbergError } from './gotenberg';

// Chromium prints headers and footers in separate documents. Embed trusted
// raster assets before conversion so all three documents have the image bytes.
export async function embedPrintImages(sections: string[], fetchImage: typeof fetch = fetch) {
  const origin = 'https://assets.themsme.com';
  const cache = new Map<string,string>();
  const result: string[] = [];
  let remaining = 24 * 1024 * 1024;
  for (const html of sections) {
    if (!html.includes(origin)) { result.push(html); continue; }
    const $ = load(html, null, false);
    for (const image of $('img[src]').toArray()) {
      const src = $(image).attr('src')!.trim();
      if (!URL.canParse(src)) continue;
      const url = new URL(src);
      if (url.origin !== origin || url.username || url.password) continue;
      let embedded = cache.get(url.href);
      if (!embedded) {
        const controller = new AbortController();
        try {
          const response = await fetchImage(url, {redirect:'error', signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
          if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
          const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
          if (!mime || !['image/jpeg','image/png','image/webp','image/gif'].includes(mime)) throw new Error('Expected a raster image');
          const reader = response.body.getReader();
          const chunks: Uint8Array[] = [];
          let size = 0;
          for (;;) {
            const {done,value} = await reader.read();
            if (done) break;
            size += value.length;
            if (size > remaining || size > 5*1024*1024) throw new Error('Image exceeds PDF embedding limit');
            chunks.push(value);
          }
          if (!size) throw new Error('Empty image');
          embedded = 'data:'+mime+';base64,'+Buffer.concat(chunks).toString('base64');
          cache.set(url.href,embedded);
        } catch (error) {
          throw new GotenbergError('Could not embed image from '+url.hostname+url.pathname+': '+(error as Error).message);
        } finally { controller.abort(); }
      }
      remaining -= embedded.length;
      if (remaining < 0) throw new GotenbergError('Embedded images exceed the per-document limit');
      $(image).attr('src',embedded);
    }
    result.push($.html());
  }
  return result;
}
