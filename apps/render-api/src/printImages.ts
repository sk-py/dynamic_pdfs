import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { load } from 'cheerio';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';
import { GotenbergError } from './gotenberg';

function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  return ip.range() === 'unicast' && (ip.kind() === 'ipv4' || (ip.toByteArray()[0] & 0xe0) === 0x20);
}

// Validate the addresses used by the actual socket, including after redirects.
const dispatcher = new Agent({ connect: {
  lookup(hostname, options, callback) {
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error || !addresses.length || addresses.some(({address}) => !publicAddress(address))) {
        callback(error ?? new Error('Image host must resolve to public addresses'), '', 0);
      } else if (options.all) {
        callback(null, addresses);
      } else {
        callback(null, addresses[0].address, addresses[0].family);
      }
    });
  }
}});

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/svg+xml', 'image/bmp', 'image/x-icon', 'image/vnd.microsoft.icon']);
const redirectCodes = new Set([301, 302, 303, 307, 308]);

async function readImage(url: URL, fetchImage: typeof fetch, signal: AbortSignal) {
  for (let hop = 0; hop <= 5; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        (isIP(host) && !publicAddress(host))) throw new Error('Expected a public HTTP(S) image URL');
    const options = { dispatcher, signal, redirect: 'manual' as const };
    const response = await fetchImage(url, options);
    if (redirectCodes.has(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      if (!location) throw new Error('Missing redirect location');
      url = new URL(location, url);
      continue;
    }
    if (!response.ok || !response.body) throw new Error('HTTP ' + response.status);
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!mime || !imageTypes.has(mime)) throw new Error('Expected an image content type');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 5 * 1024 * 1024) throw new Error('Image exceeds 5 MiB');
      chunks.push(value);
    }
    if (!size) throw new Error('Empty image');
    return 'data:' + mime + ';base64,' + Buffer.concat(chunks).toString('base64');
  }
  throw new Error('Too many redirects');
}

export async function embedPrintImages(sections: string[], fetchImage: typeof fetch = fetch) {
  const cache = new Map<string, string>();
  const result: string[] = [];
  const deadline = AbortSignal.timeout(30_000);
  let remaining = 24 * 1024 * 1024;
  for (const html of sections) {
    if (!/<img\b/i.test(html)) { result.push(html); continue; }
    const $ = load(html, null, false);
    for (const image of $('img[src]').toArray()) {
      const src = $(image).attr('src')!.trim();
      if (!/^https?:\/\//i.test(src)) continue;
      const url = URL.parse(src);
      if (!url) throw new GotenbergError('Invalid HTTP(S) image URL in header or footer');
      let embedded = cache.get(url.href);
      if (!embedded) {
        const controller = new AbortController();
        try {
          embedded = await readImage(url, fetchImage, AbortSignal.any([deadline, controller.signal, AbortSignal.timeout(10_000)]));
          cache.set(url.href, embedded);
        } catch (error) {
          throw new GotenbergError('Could not embed header/footer image from ' + url.hostname + ': ' + (error as Error).message);
        } finally {
          controller.abort();
        }
      }
      remaining -= embedded.length;
      if (remaining < 0) throw new GotenbergError('Embedded header/footer images exceed the 24 MiB limit');
      $(image).attr('src', embedded);
    }
    result.push($.html());
  }
  return result;
}
