// Match the existing server-side filename rules. This is a preview only:
// the backend still detects the real image extension and owns validation.
export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_QUEUE_FILES = 50;
export const normalizeGalleryName = value => String(value || '')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim()
  .replace(/\.[a-z0-9]+$/i, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

const extensions = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp',
  'image/gif': '.gif', 'image/avif': '.avif',
};
export function expectedFilename(file, name) {
  const extension = extensions[file?.type] ||
    (file?.name?.match(/\.(?:jpe?g|png|webp|gif|avif)$/i)?.[0] || '').toLowerCase().replace('.jpeg', '.jpg');
  const base = normalizeGalleryName(name);
  return base && extension ? base + extension : '';
}
export function galleryError(error) {
  const status = error?.response?.status;
  const data = error?.response?.data;
  if (status === 413) return 'Image or request exceeds the upload limit (15 MiB per image).';
  if (status === 409) return 'A file with this name already exists or changed. Choose a different name.';
  if (status === 429) return 'Rate limit reached. Wait before restarting the queue.';
  if (status === 401 || status === 403) return 'Admin session expired or access denied. Sign in again.';
  if (!status) return 'Connection lost or request rejected. Refresh the gallery to check whether it completed.';
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.error === 'string') return data.error;
  return 'Gallery request failed (HTTP ' + status + ').';
}
export function shouldStopGalleryBatch(error) {
  const status = error?.response?.status;
  return !status || status === 401 || status === 403 || status === 429 || status >= 500;
}

// One request per item: no concurrent memory uploads or destructive operations.
// The caller retains successful items and presents failed/untouched rows separately.
export async function runGalleryBatch(items, {
  action, onStart = () => {}, onSuccess = () => {}, onFailure = () => {},
  shouldPause = () => false, stopOnError = shouldStopGalleryBatch,
}) {
  let succeeded = 0, failed = 0, attempted = 0, stopped = false;
  for (const item of items) {
    if (shouldPause()) { stopped = true; break; }
    attempted++;
    onStart(item);
    let result;
    try {
      result = await action(item);
    } catch (error) {
      failed++;
      onFailure(item, error);
      if (stopOnError(error)) { stopped = true; break; }
      continue;
    }
    succeeded++;
    onSuccess(item, result);
  }
  return { succeeded, failed, attempted, remaining: items.length - attempted, stopped };
}
