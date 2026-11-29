/* 生成 PWA PNG 图标（192 / 512），零依赖：手写最小 PNG 编码 + zlib 压缩。
 * 运行：node scripts/make-icons.js
 * 图形：品牌底色上的三节点连线图，与 SVG 图标语义一致；512 版同时满足 maskable 安全区。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const BRAND = [124, 108, 240, 255]; // #7c6cf0
const WHITE = [255, 255, 255, 255];

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(width, height, rgba) {
  const rowLen = width * 4;
  const raw = Buffer.alloc(height * (rowLen + 1));
  for (let y = 0; y < height; y += 1) {
    raw[y * (rowLen + 1)] = 0; // filter: none
    rgba.copy(raw, y * (rowLen + 1) + 1, y * rowLen, (y + 1) * rowLen);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const idat = zlib.deflateSync(raw, {level: 9});
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const px = (x, y, c) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = c[3];
  };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) px(x, y, BRAND);

  const nodes = [[0.352, 0.352], [0.648, 0.352], [0.5, 0.648]].map(([a, b]) => [a * size, b * size]);
  const nodeR = size * 0.115;
  const edgeW = size * 0.085;

  function line(a, b) {
    const [x0, y0] = a; const [x1, y1] = b;
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= steps; i += 1) {
      const x = x0 + ((x1 - x0) * i) / steps;
      const y = y0 + ((y1 - y0) * i) / steps;
      for (let dy = -edgeW / 2; dy <= edgeW / 2; dy += 1) {
        for (let dx = -edgeW / 2; dx <= edgeW / 2; dx += 1) px(Math.round(x + dx), Math.round(y + dy), WHITE);
      }
    }
  }
  line(nodes[0], nodes[1]);
  line(nodes[0], nodes[2]);
  line(nodes[1], nodes[2]);

  for (const [cx, cy] of nodes) {
    for (let y = -nodeR; y <= nodeR; y += 1) {
      for (let x = -nodeR; x <= nodeR; x += 1) {
        if (x * x + y * y <= nodeR * nodeR) px(Math.round(cx + x), Math.round(cy + y), WHITE);
      }
    }
  }
  return encodePNG(size, size, rgba);
}

const outDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(outDir, {recursive: true});
for (const size of [192, 512]) {
  const file = path.join(outDir, `icon-${size}.png`);
  fs.writeFileSync(file, drawIcon(size));
  console.log(`已写入 ${file}（${size}×${size}，${fs.statSync(file).size} B）`);
}
