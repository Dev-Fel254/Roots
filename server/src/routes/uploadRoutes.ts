import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { getDb } from '../db/database.js';
import { uploadLimiter } from '../middleware/rateLimit.js';
import { processUploadedPhoto, resolveMediaUrl } from '../services/imageService.js';
import { nowIso } from '../utils/security.js';

export const uploadRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxUploadBytes,
    files: 2,
  },
});

const uploadFields = upload.fields([
  { name: 'cropped', maxCount: 1 },
  { name: 'original', maxCount: 1 },
]);

uploadRouter.post(
  '/photo',
  uploadLimiter,
  (req, res, next) => {
    uploadFields(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: 'That photograph is too large (over 15 MB). Please choose a smaller photo.',
        });
        return;
      }
      res.status(400).json({
        error: 'We could not read that photograph upload. Please try choosing the photo again.',
      });
    });
  },
  async (req, res) => {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const croppedFile = files?.cropped?.[0];
      const originalFile = files?.original?.[0];

      if (!croppedFile) {
        res.status(400).json({
          error: 'Please choose and adjust a photograph before saving.',
        });
        return;
      }

      const processed = await processUploadedPhoto({
        croppedBuffer: croppedFile.buffer,
        originalBuffer: originalFile?.buffer,
        originalFilename:
          originalFile?.originalname || croppedFile.originalname || 'family-photo.jpg',
      });

      const db = getDb();
      const ts = nowIso();
      const isAdmin = req.user?.role === 'admin';
      const personId =
        typeof req.body?.personId === 'string' && req.body.personId ? req.body.personId : null;
      if (personId && !req.user) {
        res.status(401).json({
          error: 'Please sign in before uploading a photo to an existing family record.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }
      const caption =
        typeof req.body?.caption === 'string' ? req.body.caption.slice(0, 300) : null;
      const yearTaken = req.body?.yearTaken ? Number(req.body.yearTaken) || null : null;

      await db.execute(
        `INSERT INTO photographs (
          id, person_id, original_filename, original_path, profile_path, thumb_path,
          mime_type, size_bytes, width, height, caption, year_taken, uploaded_by, status, is_sample, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          processed.id,
          personId,
          processed.originalFilename,
          processed.originalPath,
          processed.profilePath,
          processed.thumbPath,
          processed.mimeType,
          processed.sizeBytes,
          processed.width,
          processed.height,
          caption,
          yearTaken,
          req.user?.id || null,
          isAdmin ? 'approved' : 'pending',
          ts,
        ]
      );

      res.status(201).json({
        photo: {
          id: processed.id,
          profileUrl: resolveMediaUrl(processed.profilePath),
          thumbUrl: resolveMediaUrl(processed.thumbPath),
          originalUrl: resolveMediaUrl(processed.originalPath),
          status: isAdmin ? 'approved' : 'pending',
        },
      });
    } catch (err) {
      const message =
        err instanceof Error &&
        (err.message.includes('Please choose') ||
          err.message.includes('BLOB_STORE_ID') ||
          err.message.includes('BLOB_READ_WRITE_TOKEN'))
          ? err.message
          : 'We could not save that photograph. Please try a JPG, PNG, or WEBP image under 15 MB.';
      res.status(400).json({ error: message });
    }
  }
);
