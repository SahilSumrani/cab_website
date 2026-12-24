import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  root: 'frontend',
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        configure(proxy) {
          proxy.on('error', (_error, _req, res) => {
            if (res && !res.headersSent && typeof res.writeHead === 'function') {
              res.writeHead(503, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  code: 'BACKEND_UNAVAILABLE',
                  error: 'Booking service is unavailable',
                }),
              );
            }
          });
        },
      },
      '/socket.io': { target: 'http://127.0.0.1:8080', ws: true },
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: Object.fromEntries(
        [
          'index',
          'booking/index',
          'profile/index',
          'admin/index',
          'driver/index',
          'track/index',
        ].map((p) => [p, resolve('frontend', p + '.html')]),
      ),
    },
  },
});
