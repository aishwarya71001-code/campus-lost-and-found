import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

export function parseDataUrlImage(dataUrl: string): {
  mimeType: string;
  base64: string;
  buffer: Buffer;
} {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!match) {
    throw new Error('Only JPEG, PNG, and WebP images are supported.');
  }
  const mimeType = match[1]!;
  const base64 = match[2]!;
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be 5 MB or smaller.');
  }

  // Verify basic image file signature bytes
  const isJpeg =
    mimeType === 'image/jpeg' &&
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const isPng =
    mimeType === 'image/png' &&
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isWebp =
    mimeType === 'image/webp' &&
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new Error('Uploaded file content does not match a valid image format.');
  }

  return { mimeType, base64, buffer };
}

export function saveUploadedImage(dataUrl: string): {
  imageUrl: string;
  mimeType: string;
  filename: string;
} {
  ensureUploadsDir();
  const { mimeType, buffer } = parseDataUrlImage(dataUrl);
  const ext = ALLOWED_MIME_EXT[mimeType] ?? '.jpg';
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);

  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid upload destination.');
  }

  fs.writeFileSync(targetPath, buffer);
  return {
    imageUrl: `/api/uploads/${filename}`,
    mimeType,
    filename,
  };
}

export function resolveSafeUploadPath(filename: string): string | null {
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/.test(filename)) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function readImageAsBase64ForAi(imageUrl: string): {
  mimeType: string;
  base64: string;
} | null {
  try {
    let resolvedPath: string | null = null;
    if (imageUrl.startsWith('/api/uploads/')) {
      const name = imageUrl.slice('/api/uploads/'.length);
      resolvedPath = resolveSafeUploadPath(name);
    } else if (imageUrl.startsWith('/src/assets/images/')) {
      const assetsBase = path.resolve(process.cwd(), 'src', 'assets', 'images');
      const rel = imageUrl.slice('/src/assets/images/'.length);
      const candidate = path.resolve(assetsBase, rel);
      if (candidate.startsWith(assetsBase + path.sep)) {
        resolvedPath = candidate;
      }
    }
    if (!resolvedPath || !fs.existsSync(resolvedPath)) return null;
    const ext = path.extname(resolvedPath).toLowerCase();
    const mimeType =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    const data = fs.readFileSync(resolvedPath);
    if (data.length > MAX_IMAGE_BYTES) return null;
    return { mimeType, base64: data.toString('base64') };
  } catch {
    return null;
  }
}
