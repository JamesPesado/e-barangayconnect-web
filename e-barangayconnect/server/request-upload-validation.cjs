function validateIdAttachmentBuffer(file) {
  if (!file?.buffer || file.size > 5 * 1024 * 1024) return false;
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(file.mimetype)) return false;
  const bytes = file.buffer;
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const webp = bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF'
    && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  return (jpeg && file.mimetype === 'image/jpeg')
    || (png && file.mimetype === 'image/png')
    || (webp && file.mimetype === 'image/webp');
}

module.exports = { validateIdAttachmentBuffer };
