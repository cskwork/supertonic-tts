import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootAssetsDir = path.resolve(__dirname, 'assets');

// Serves the local model files in development. Range requests are answered
// because the app downloads the model in segments.
function serveRootAssets() {
  return {
    name: 'serve-root-assets',
    configureServer(server) {
      server.middlewares.use('/assets', (req, res, next) => {
        const urlPath = decodeURIComponent((req.url || '').split('?')[0]);
        const filePath = path.resolve(rootAssetsDir, `.${urlPath}`);
        const stat = filePath.startsWith(rootAssetsDir + path.sep)
          && statSync(filePath, { throwIfNoEntry: false });
        if (!stat || !stat.isFile()) {
          next();
          return;
        }

        const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '');
        if (!range) {
          res.setHeader('Content-Length', stat.size);
          createReadStream(filePath).pipe(res);
          return;
        }
        const start = Number(range[1]);
        const end = Math.min(Number(range[2]), stat.size - 1);
        if (start > end) {
          res.writeHead(416).end();
          return;
        }
        res.writeHead(206, {
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`
        });
        createReadStream(filePath, { start, end }).pipe(res);
      });
    }
  };
}

// GH Pages serves the site under https://<user>.github.io/<repo>/, so all
// relative asset URLs must be prefixed. Pass VITE_BASE at build time to
// control this (default `/` works for Vercel and custom domains).
const base = process.env.VITE_BASE || '/';

export default defineConfig({
  root: 'app',
  base,
  publicDir: false,
  plugins: [serveRootAssets()],
  server: {
    port: 3000,
    open: true,
    fs: {
      allow: [__dirname]
    }
  },
  build: {
    target: 'esnext',
    outDir: '../dist',
    emptyOutDir: true
  },
  worker: {
    format: 'es'
  },
  optimizeDeps: {
    exclude: ['onnxruntime-web']
  }
});
