import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { resolve } from 'path';

export default defineConfig({
  root: '.',
  publicDir: 'assets',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    minify: 'esbuild',
    sourcemap: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin.html'),
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]',
      },
    },
  },
  plugins: [
    viteStaticCopy({
      targets: [
        { src: 'assets/*', dest: 'assets' },
        { src: '*.js', dest: '' },
        { src: '*.css', dest: '' },
        { src: 'firebase-messaging-sw.js', dest: '' },
        { src: 'manifest-admin.json', dest: '' },
        { src: 'vercel.json', dest: '' },
      ],
    }),
  ],
  // Expõe também variáveis VAPID_* ao navegador (o push.js lê import.meta.env.VAPID_KEY)
  envPrefix: ['VITE_', 'VAPID_'],
  server: {
    port: 3000,
    open: true,
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, '.'),
    },
  },
});