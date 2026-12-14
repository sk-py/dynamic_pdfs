/** Store a portable raster image in the document until an asset store is configured. */
export function uploadImage(file: File): Promise<string> {
  if (!['image/jpeg','image/png','image/gif','image/webp'].includes(file.type)) {
    return Promise.reject(new Error('Choose a JPEG, PNG, GIF or WebP image'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}
