import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpSync, existsSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const distDir = resolve(root, 'dist');

async function runBuild() {
  console.log('[Tans] Cleaning dist/...');
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  console.log('[Tans] Building extension UI pages (popup, options, pdf-reader, vocab)...');
  await build({
    root,
    base: './',
    plugins: [react()],
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: resolve(root, 'src/pages/popup/index.html'),
          options: resolve(root, 'src/pages/options/index.html'),
          'pdf-reader': resolve(root, 'src/pages/pdf-reader/index.html'),
          vocab: resolve(root, 'src/pages/vocab/index.html'),
        },
      },
    },
  });

  console.log('[Tans] Building background service worker...');
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('[Tans] Building content script (IIFE)...');
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/content/index.ts'),
        name: 'TansContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('[Tans] Building YouTube MAIN-world hook (IIFE)...');
  await build({
    root,
    configFile: false,
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(root, 'src/content/video/youtube-hook.ts'),
        name: 'TansYouTubeHook',
        formats: ['iife'],
        fileName: () => 'youtube-hook.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log('[Tans] Copying manifest, icons, and PDF.js worker...');
  copyFileSync(resolve(root, 'public/manifest.json'), resolve(distDir, 'manifest.json'));
  if (existsSync(resolve(root, 'public/icons'))) {
    cpSync(resolve(root, 'public/icons'), resolve(distDir, 'icons'), { recursive: true });
  }

  const pdfWorkerSrc = resolve(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs');
  if (existsSync(pdfWorkerSrc)) {
    copyFileSync(pdfWorkerSrc, resolve(distDir, 'pdf.worker.min.mjs'));
  } else {
    console.warn('[Tans] Warning: pdf.worker.min.mjs not found at', pdfWorkerSrc);
  }

  console.log('[Tans] Build complete! Load dist/ as an unpacked extension in Chrome/Edge.');
}

runBuild().catch((err) => {
  console.error('[Tans] Build failed:', err);
  process.exit(1);
});
