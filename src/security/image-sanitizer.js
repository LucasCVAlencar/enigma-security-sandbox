const sharp = require('sharp');

const imageTypes = Object.freeze({
  'image/jpeg': { format: 'jpeg', extension: '.jpg' },
  'image/png': { format: 'png', extension: '.png' },
  'image/webp': { format: 'webp', extension: '.webp' }
});
const maxImagePixels = 60_000_000;

class InvalidImageError extends Error {
  constructor(cause) {
    super('Image could not be decoded or normalized.', cause ? { cause } : undefined);
    this.name = 'InvalidImageError';
  }
}

function stripPngAncillaryChunks(buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!buffer.subarray(0, 8).equals(signature)) throw new InvalidImageError();

  const chunks = [buffer.subarray(0, 8)];
  let offset = 8;
  let foundEnd = false;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const end = offset + length + 12;
    if (end > buffer.length) throw new InvalidImageError();
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if ((type.charCodeAt(0) & 0x20) === 0 || type === 'tRNS') {
      chunks.push(buffer.subarray(offset, end));
    }
    offset = end;
    if (type === 'IEND') {
      foundEnd = true;
      break;
    }
  }
  if (!foundEnd) throw new InvalidImageError();
  return Buffer.concat(chunks);
}

async function sanitizeImage(buffer, mimeType) {
  const imageType = imageTypes[mimeType];
  if (!imageType) throw new InvalidImageError();

  const image = sharp(buffer, { failOn: 'error', limitInputPixels: maxImagePixels });
  let metadata;
  try {
    metadata = await image.metadata();
  } catch (error) {
    throw new InvalidImageError(error);
  }
  if (metadata.format !== imageType.format
      || !metadata.width
      || !metadata.height
      || metadata.width * metadata.height > maxImagePixels) {
    throw new InvalidImageError();
  }

  try {
    let output = image.rotate();
    if (imageType.format === 'jpeg') output = output.jpeg({ quality: 90, mozjpeg: true });
    if (imageType.format === 'png') output = output.png({ compressionLevel: 9 });
    if (imageType.format === 'webp') output = output.webp({ quality: 90 });
    const sanitizedBuffer = await output.toBuffer();
    return {
      buffer: imageType.format === 'png'
        ? stripPngAncillaryChunks(sanitizedBuffer)
        : sanitizedBuffer,
      extension: imageType.extension,
      mimeType
    };
  } catch (error) {
    throw new InvalidImageError(error);
  }
}

module.exports = { InvalidImageError, sanitizeImage };
