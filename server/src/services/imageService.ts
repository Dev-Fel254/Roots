import fs from 'node:fs';
import path from 'node:path';
import { put } from '@vercel/blob';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { newId } from '../utils/security.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'jpg', 'png', 'webp', 'gif', 'avif', 'tiff']);

export interface ProcessedPhotoResult {
  id: string;
  originalFilename: string;
  originalPath: string;
  profilePath: string;
  thumbPath: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export function resolveMediaUrl(storedPath: string | null | undefined): string | null {
  if (!storedPath) return null;
  if (storedPath.startsWith('http://') || storedPath.startsWith('https://')) {
    return storedPath;
  }
  return `/uploads/${storedPath}`;
}

export function isBlobStorageConfigured(): boolean {
  return Boolean(env.blobToken || env.blobStoreId);
}

export function ensureUploadDirs(): void {
  if (isBlobStorageConfigured() || env.isVercel) return;
  fs.mkdirSync(path.join(env.uploadDir, 'originals'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadDir, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadDir, 'thumbs'), { recursive: true });
}

export async function processUploadedPhoto(options: {
  croppedBuffer: Buffer;
  originalBuffer?: Buffer;
  originalFilename: string;
}): Promise<ProcessedPhotoResult> {
  const sourceForOriginal = options.originalBuffer || options.croppedBuffer;

  // Validate actual image headers via sharp metadata
  const originalMeta = await sharp(sourceForOriginal).metadata();
  const croppedMeta = await sharp(options.croppedBuffer).metadata();

  if (!originalMeta.format || !ALLOWED_FORMATS.has(originalMeta.format.toLowerCase())) {
    throw new Error('Please choose a standard photograph file (JPG, PNG, WEBP, or GIF).');
  }
  if (!croppedMeta.format || !ALLOWED_FORMATS.has(croppedMeta.format.toLowerCase())) {
    throw new Error('The adjusted photograph format could not be processed.');
  }

  const photoId = newId('photo');
  const origExt = originalMeta.format === 'jpeg' ? 'jpg' : originalMeta.format;
  const origMime = `image/${originalMeta.format === 'jpg' ? 'jpeg' : originalMeta.format}`;

  const originalRel = `originals/${photoId}.${origExt}`;
  const profileRel = `profiles/${photoId}.webp`;
  const thumbRel = `thumbs/${photoId}.webp`;

  const orientedOriginalBuffer = await sharp(sourceForOriginal).rotate().toBuffer();
  const profileBuffer = await sharp(options.croppedBuffer)
    .rotate()
    .resize(512, 512, { fit: 'cover' })
    .webp({ quality: 84 })
    .toBuffer();
  const thumbBuffer = await sharp(options.croppedBuffer)
    .rotate()
    .resize(160, 160, { fit: 'cover' })
    .webp({ quality: 80 })
    .toBuffer();

  // In Vercel / cloud deployments with Vercel Blob (OIDC BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN)
  if (isBlobStorageConfigured()) {
    const tokenOpt = env.blobToken ? { token: env.blobToken } : {};
    const [origBlob, profileBlob, thumbBlob] = await Promise.all([
      put(`roots-and-branches/${originalRel}`, orientedOriginalBuffer, {
        access: 'public',
        contentType: origMime,
        ...tokenOpt,
      }),
      put(`roots-and-branches/${profileRel}`, profileBuffer, {
        access: 'public',
        contentType: 'image/webp',
        ...tokenOpt,
      }),
      put(`roots-and-branches/${thumbRel}`, thumbBuffer, {
        access: 'public',
        contentType: 'image/webp',
        ...tokenOpt,
      }),
    ]);

    return {
      id: photoId,
      originalFilename: options.originalFilename.slice(0, 180),
      originalPath: origBlob.url,
      profilePath: profileBlob.url,
      thumbPath: thumbBlob.url,
      mimeType: 'image/webp',
      sizeBytes: profileBuffer.length,
      width: 512,
      height: 512,
    };
  }

  if (env.isVercel) {
    throw new Error(
      'Photo uploads on Vercel require a connected Vercel Blob store (BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN).'
    );
  }

  // Local / persistent disk storage
  ensureUploadDirs();
  await fs.promises.writeFile(path.join(env.uploadDir, originalRel), orientedOriginalBuffer);
  await fs.promises.writeFile(path.join(env.uploadDir, profileRel), profileBuffer);
  await fs.promises.writeFile(path.join(env.uploadDir, thumbRel), thumbBuffer);

  return {
    id: photoId,
    originalFilename: options.originalFilename.slice(0, 180),
    originalPath: originalRel,
    profilePath: profileRel,
    thumbPath: thumbRel,
    mimeType: 'image/webp',
    sizeBytes: profileBuffer.length,
    width: 512,
    height: 512,
  };
}
