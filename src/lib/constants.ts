export const STORAGE_BUCKET = 'user-files';
// 留空则由 AI-Gateway `/v1/models` 动态决定；填了就在网关可用模型里优先用它。
export const AI_MODEL_PREFERENCE = (process.env.NEXT_PUBLIC_AI_MODEL || '').trim();
export const TEXT_MIME_TYPES = ['text/plain', 'text/markdown', 'application/json'];
export const IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const ACCEPTED_MIME_TYPES = [...TEXT_MIME_TYPES, ...IMAGE_MIME_TYPES];
export const TEXT_FILE_EXTENSIONS = ['.txt', '.md', '.markdown', '.json'];
export const IMAGE_FILE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];
export const ACCEPTED_FILE_EXTENSIONS = [...TEXT_FILE_EXTENSIONS, ...IMAGE_FILE_EXTENSIONS];
export const ACCEPTED_UPLOAD_TYPES = [...ACCEPTED_MIME_TYPES, ...ACCEPTED_FILE_EXTENSIONS];

function getFileExtension(fileName: string) {
  const normalized = fileName.trim().toLowerCase();
  const dotIndex = normalized.lastIndexOf('.');
  return dotIndex >= 0 ? normalized.slice(dotIndex) : '';
}

export function isTextFile(mimeType?: string | null) {
  return Boolean(mimeType && TEXT_MIME_TYPES.includes(mimeType));
}

export function isImageFile(mimeType?: string | null) {
  return Boolean(mimeType && IMAGE_MIME_TYPES.includes(mimeType));
}

export function inferMimeType(fileName: string) {
  const extension = getFileExtension(fileName);
  if (extension === '.md' || extension === '.markdown') return 'text/markdown';
  if (extension === '.txt') return 'text/plain';
  if (extension === '.json') return 'application/json';
  if (extension === '.png') return 'image/png';
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg';
  if (extension === '.webp') return 'image/webp';
  return '';
}

export function validateUploadType(file: File) {
  return ACCEPTED_MIME_TYPES.includes(file.type) || ACCEPTED_FILE_EXTENSIONS.includes(getFileExtension(file.name));
}
