import { createServer } from 'http';
import { readFileSync, statSync } from 'fs';
import { extname, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(fileURLToPath(import.meta.url));

const PORT = 3000;

const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.wasm': 'application/wasm',
};

const server = createServer((req, res) => {
    let pathname = req.url.split('?')[0];
    if (pathname === '/') pathname = '/index.html';

    const fullPath = ROOT + pathname;
    try {
        const stats = statSync(fullPath);
        if (stats.isFile()) {
            const data = readFileSync(fullPath);
            const ext = extname(pathname);
            res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
            res.end(data);
        } else {
            res.writeHead(404);
            res.end('Not found');
        }
    } catch (e) {
        res.writeHead(404);
        res.end('Not found');
    }
});

server.listen(PORT, () => {
    console.log(`Veggie Survivors running at http://localhost:${PORT}`);
});
