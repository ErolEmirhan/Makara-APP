// Allow only a bounded monochrome bitmap; reconstruct the PNG locally, without HTML,
// external URLs, user-provided SVG, native dependencies or arbitrary image decoders.
const { deflateSync } = require('zlib');
const { canSendCategoryNote } = require('./bosna-category-note');
const MAX_WIDTH = 384;
const MAX_HEIGHT = 1152;

function decodeRaster(raster) {
  const { width, height, bits } = raster || {};
  if (!Number.isInteger(width) || width < 1 || width > MAX_WIDTH ||
      !Number.isInteger(height) || height < 1 || height > MAX_HEIGHT || typeof bits !== 'string') {
    throw new Error('Görsel boyutu geçersiz.');
  }
  const stride = Math.ceil(width / 8);
  const expected = stride * height;
  if (bits.length !== Math.ceil(expected / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(bits)) {
    throw new Error('Görsel verisi geçersiz.');
  }
  const packed = Buffer.from(bits, 'base64');
  if (packed.length !== expected || packed.toString('base64') !== bits) throw new Error('Görsel verisi geçersiz.');
  return { width, height, stride, packed };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function pngChunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  let crc = 0xffffffff;
  for (const value of name) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8);
  for (const value of data) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8);
  const head = Buffer.alloc(4);
  const tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([head, name, data, tail]);
}

function rasterToPng(raster) {
  const { width, height, stride, packed } = decodeRaster(raster);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 1; // 1-bit grayscale
  header[9] = 0;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    // PNG bit 0 is black; wire format bit 1 is black.
    for (let x = 0; x < stride; x++) scanlines[y * (stride + 1) + x + 1] = packed[y * stride + x] ^ 255;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(scanlines)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCategoryImageJob({ activeBranchKey, data, staff, categories, printerAssignments }) {
  if (activeBranchKey !== 'bosna' || data?.branchKey !== 'bosna') throw new Error('Görsel yazdırma yalnızca Bosna şubesinde kullanılabilir.');
  if (!canSendCategoryNote(staff, activeBranchKey)) throw new Error('Görsel yazdırmak için müdür yetkisi gerekir.');
  if (data.categoryId == null || String(data.categoryId).trim() === '') throw new Error('Kategori seçiniz.');
  const category = (categories || []).find((item) => String(item.id) === String(data.categoryId));
  if (!category) throw new Error('Kategori kasada bulunamadı.');
  const assignment = (printerAssignments || []).find((item) =>
    String(item.category_id) === String(category.id) && String(item.printerName || '').trim()
  );
  if (!assignment) throw new Error(category.name + ' kategorisine yazıcı atanmamış.');
  const png = rasterToPng(data.raster);
  // Preserve the 203-dpi dot geometry at 8 dots/mm. No headline or extra text on the drawing.
  const widthMm = data.raster.width / 8;
  const heightMm = data.raster.height / 8;
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>
    @page{size:58mm auto;margin:0}
    *{box-sizing:border-box}
    body{margin:0;width:54mm;padding:2mm 0 0;background:white;text-align:center}
    img{display:block;margin:0 auto;width:${widthMm}mm;height:${heightMm}mm;max-width:100%;image-rendering:pixelated;break-inside:avoid}
    </style></head><body><img alt="" width="${data.raster.width}" height="${data.raster.height}" src="data:image/png;base64,${png.toString('base64')}"></body></html>`;
  return { printerName: assignment.printerName, categoryName: category.name, html };
}
module.exports = { decodeRaster, rasterToPng, createCategoryImageJob };
