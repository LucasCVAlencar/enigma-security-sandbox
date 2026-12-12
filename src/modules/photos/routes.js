const { Router } = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const multer = require('multer');
const config = require('../../config');
const { pool } = require('../../db');
const { HttpError } = require('../../errors');
const { asyncHandler } = require('../../middleware/async-handler');
const { requireAdmin, requireAuth } = require('../../middleware/session');
const { requireCsrf } = require('../../middleware/csrf');
const { InvalidImageError, sanitizeImage } = require('../../security/image-sanitizer');

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_PHOTO_BYTES, files: 1 }
});

router.get('/', requireAuth, asyncHandler(async (_request, response) => {
  const result = await pool.query(
    'SELECT id, mime_type, created_at FROM photos ORDER BY created_at DESC'
  );
  response.json({ photos: result.rows });
}));

router.get('/:photoId/content', requireAuth, asyncHandler(async (request, response) => {
  const result = await pool.query(
    'SELECT storage_key, mime_type FROM photos WHERE id = $1',
    [request.params.photoId]
  );
  if (!result.rowCount) throw new HttpError(404, 'Photo not found.');
  const photo = result.rows[0];
  const image = await fs.readFile(path.join(config.PHOTO_STORAGE_DIR, photo.storage_key));
  response.set({
    'Content-Type': photo.mime_type,
    'Content-Length': image.length,
    'Content-Disposition': 'inline',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.send(image);
}));

function detectImageType(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', extension: '.jpg' };
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mime: 'image/png', extension: '.png' };
  }
  if (buffer.length >= 12
      && buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { mime: 'image/webp', extension: '.webp' };
  }
  return null;
}

router.post('/', requireAdmin, requireCsrf, upload.single('photo'),
  asyncHandler(async (request, response) => {
    if (!request.file) throw new HttpError(400, 'Select a photo.');
    const detected = detectImageType(request.file.buffer);
    if (!detected) throw new HttpError(400, 'Invalid format. Use JPEG, PNG, or WebP.');
    let sanitized;
    try {
      sanitized = await sanitizeImage(request.file.buffer, detected.mime);
    } catch (error) {
      if (error instanceof InvalidImageError) {
        throw new HttpError(400, 'The photo is invalid or exceeds the pixel limit.');
      }
      throw error;
    }

    await fs.mkdir(config.PHOTO_STORAGE_DIR, { recursive: true, mode: 0o700 });
    const id = randomUUID();
    const storageKey = `${id}${sanitized.extension}`;
    const filePath = path.join(config.PHOTO_STORAGE_DIR, storageKey);
    await fs.writeFile(filePath, sanitized.buffer, { flag: 'wx', mode: 0o600 });
    try {
      await pool.query(
        `INSERT INTO photos (id, storage_key, mime_type, size_bytes, uploaded_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, storageKey, sanitized.mimeType, sanitized.buffer.length, request.session.user_id]
      );
    } catch (error) {
      await fs.unlink(filePath);
      throw error;
    }
    response.status(201).json({ photo: { id, mimeType: sanitized.mimeType } });
  }));

router.delete('/:photoId', requireAdmin, requireCsrf, asyncHandler(async (request, response) => {
  const result = await pool.query(
    'DELETE FROM photos WHERE id = $1 RETURNING storage_key',
    [request.params.photoId]
  );
  if (!result.rowCount) throw new HttpError(404, 'Photo not found.');
  await fs.unlink(path.join(config.PHOTO_STORAGE_DIR, result.rows[0].storage_key));
  response.status(204).end();
}));

module.exports = router;
