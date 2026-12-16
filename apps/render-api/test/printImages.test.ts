import { expect, it, vi } from 'vitest';
import { embedPrintImages, publicImageAddresses } from '../src/printImages';
import { renderTemplateToPdf } from '../src/render';

it('previews a broken image once across sections and keeps final rendering strict', async () => {
  const src = 'https://images.example/photo.jpg?token=secret';
  const doc = { type: 'doc', content: [{ type: 'image', attrs: { src } }] };
  const template = { body: doc, header: doc, footer: doc };
  const download = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('timeout'));
  try {
    const files: string[] = [];
    await renderTemplateToPdf(template, {}, { preview: true, fetchImpl: async (_, init) => {
      for (const file of (init!.body as FormData).getAll('files') as File[]) files.push(await file.text());
      return new Response('preview');
    } });
    expect(download).toHaveBeenCalledTimes(1);
    expect(files).toHaveLength(3);
    for (const html of files) {
      expect(html).toContain('Image unavailable: images.example');
      expect(html).not.toContain('secret');
    }
    await expect(renderTemplateToPdf(template, {})).rejects.toThrow('Could not embed image from images.example');
  } finally {
    download.mockRestore();
  }
});

it('keeps a usable public address when DNS also returns translated or private addresses', () => {
  const ipv4 = { address: '8.8.8.8', family: 4 };
  const restricted = [
    { address: '64:ff9b::808:808', family: 6 },
    { address: '10.0.0.1', family: 4 },
    { address: '::ffff:127.0.0.1', family: 6 },
  ];
  expect(publicImageAddresses([...restricted, ipv4])).toEqual([ipv4]);
  expect(publicImageAddresses(restricted)).toEqual([]);
});

it('embeds a redirected public URL once across header and footer', async () => {
  const fetchImage = vi.fn<typeof fetch>(async url => String(url).includes('one.example')
    ? new Response(null, {status: 302, headers: {location: 'https://two.example/logo'}})
    : new Response('logo', {headers: {'content-type': 'image/png'}}));
  const section = '<img src="https://one.example/logo?signature=abc">';
  expect(await embedPrintImages([section, section], fetchImage)).toEqual(Array(2).fill('<img src="data:image/png;base64,bG9nbw==">'));
  expect(fetchImage).toHaveBeenCalledTimes(2);
});

it('rejects a private redirect before sending the second request', async () => {
  const fetchImage = vi.fn<typeof fetch>(async () => new Response(null, {
    status: 302, headers: {location: 'http://127.0.0.1/logo'}
  }));
  await expect(embedPrintImages(['<img src="https://public.example/logo">'], fetchImage)).rejects.toThrow('public HTTP(S)');
  expect(fetchImage).toHaveBeenCalledTimes(1);
});
