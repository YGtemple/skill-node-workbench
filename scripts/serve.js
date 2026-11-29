/* 零依赖本地静态服务器：用于在 http://localhost 下体验 PWA / Service Worker。
 * 运行：node scripts/serve.js [端口]  （默认 8731，可用 PORT 环境变量覆盖）
 * 仅为本机开发预览使用，不承担后端代理职责。 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const port = Number(process.argv[2] || process.env.PORT || 8731);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const resolved = path.normalize(path.join(root, decoded));
  return resolved.startsWith(root) ? resolved : null;
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {'Content-Type': 'text/plain; charset=utf-8'});
    res.end('Method Not Allowed');
    return;
  }
  let filePath = safePath(req.url);
  if (!filePath) {
    res.writeHead(403, {'Content-Type': 'text/plain; charset=utf-8'});
    res.end('Forbidden');
    return;
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }
  const serve = (file) => {
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
        res.end('Not Found');
        return;
      }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-cache'});
      res.end(req.method === 'HEAD' ? '' : buf);
    });
  };
  if (fs.existsSync(filePath)) {
    serve(filePath);
  } else if (/text\/html/.test(req.headers.accept || '')) {
    serve(path.join(root, 'index.html')); // 单页应用回退
  } else {
    res.writeHead(404, {'Content-Type': 'text/plain; charset=utf-8'});
    res.end('Not Found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`技能节点工作台已在 http://127.0.0.1:${port}/ 启动（根目录：${root}）`);
});
