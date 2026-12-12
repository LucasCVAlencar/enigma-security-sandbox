const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { InvalidImageError, sanitizeImage } = require('../src/security/image-sanitizer');

function pngChunkTypes(buffer) {
  const chunks = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    chunks.push(type);
    offset += length + 12;
    if (type === 'IEND') break;
  }
  return chunks;
}

test('sanitizing a JPEG removes EXIF and XMP while preserving its image', async () => {
  const source = await sharp({
    create: { width: 24, height: 16, channels: 3, background: { r: 12, g: 34, b: 56 } }
  })
    .jpeg()
    .withExif({ IFD0: { Artist: 'test-metadata' } })
    .withXmp('<x:xmpmeta>test-metadata</x:xmpmeta>')
    .toBuffer();

  const sanitized = await sanitizeImage(source, 'image/jpeg');
  const metadata = await sharp(sanitized.buffer).metadata();

  assert.equal(sanitized.mimeType, 'image/jpeg');
  assert.equal(sanitized.extension, '.jpg');
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.width, 24);
  assert.equal(metadata.height, 16);
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.iptc, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.equal(metadata.icc, undefined);
});

test('sanitizing a PNG removes density metadata', async () => {
  const source = await sharp({
    create: { width: 20, height: 12, channels: 3, background: { r: 45, g: 67, b: 89 } }
  })
    .png()
    .withMetadata({ density: 300 })
    .toBuffer();

  const sanitized = await sanitizeImage(source, 'image/png');
  const metadata = await sharp(sanitized.buffer).metadata();

  assert.equal(sanitized.mimeType, 'image/png');
  assert.equal(metadata.format, 'png');
  assert.equal(metadata.width, 20);
  assert.equal(metadata.height, 12);
  assert.equal(pngChunkTypes(sanitized.buffer).includes('pHYs'), false);
  assert.equal(pngChunkTypes(sanitized.buffer).some((type) => (
    ['eXIf', 'tEXt', 'zTXt', 'iTXt', 'iCCP', 'sRGB', 'gAMA', 'cHRM'].includes(type)
  )), false);
  assert.equal(metadata.exif, undefined);
});

test('sanitizing a WebP removes EXIF and XMP', async () => {
  const source = await sharp({
    create: { width: 18, height: 12, channels: 3, background: { r: 22, g: 44, b: 66 } }
  })
    .webp()
    .withExif({ IFD0: { Artist: 'test-metadata' } })
    .withXmp('<x:xmpmeta>test-metadata</x:xmpmeta>')
    .toBuffer();

  const sanitized = await sanitizeImage(source, 'image/webp');
  const metadata = await sharp(sanitized.buffer).metadata();

  assert.equal(sanitized.mimeType, 'image/webp');
  assert.equal(sanitized.extension, '.webp');
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.width, 18);
  assert.equal(metadata.height, 12);
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.iptc, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.equal(metadata.icc, undefined);
});

test('invalid image data is rejected instead of stored', async () => {
  await assert.rejects(
    sanitizeImage(Buffer.from('not an image'), 'image/jpeg'),
    InvalidImageError
  );
});
