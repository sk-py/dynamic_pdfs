import { useRef, useState, type ChangeEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { uploadImage } from '../api/uploadImage';

const MAX_BYTES = 5 * 1024 * 1024;

/** Toolbar button: pick an image from the PC, upload it, insert the returned URL into the editor. */
export function ImageUploadButton({ editor }: { editor: Editor }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (!file.type.startsWith('image/')) throw new Error('Please choose an image file');
      if (file.size > MAX_BYTES) throw new Error('Image must be 5 MB or smaller');
      setUploading(true);
      const src = await uploadImage(file);
      editor.chain().focus().setImage({ src, alt: file.name }).run();
    } catch (err) {
      window.alert((err as Error).message);
    } finally {
      setUploading(false);
      input.value = ''; // allow re-picking the same file
    }
  }

  return (
    <>
      <button type="button" title="Upload an image from your computer" disabled={uploading} onMouseDown={(e) => e.preventDefault()} onClick={() => inputRef.current?.click()}>
        {uploading ? 'Uploading…' : 'Upload image'}
      </button>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={onFile} />
    </>
  );
}
