import { expect, it, vi } from 'vitest';
import { embedPrintImages } from '../src/printImages';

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
