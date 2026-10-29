const DUMMY_URL = 'https://utkarshsite.blob.core.windows.net/alphabet/ecom-images%2F3c2d779e3f354a59890b8bf41148f7c8.png';

/**
 * Uploads an image and resolves to its public (Azure blob) URL.
 * DUMMY for now: no backend exists yet, so it fakes latency and returns a fixed URL.
 */
export async function uploadImage(file: File): Promise<string> {
  // TODO: replace with the real call once the API exists, e.g.
  // const body = new FormData();
  // body.append('file', file);
  // const res = await fetch('/api/upload-image', { method: 'POST', body });
  // if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  // return (await res.json()).url as string;
  void file;
  await new Promise((r) => setTimeout(r, 800));
  return DUMMY_URL;
}
