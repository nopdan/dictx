import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const rawBase = (process.env.BASE_PATH || '').trim().replace(/\/+$/, '');
const basePath: '' | `/${string}` = rawBase
  ? rawBase.startsWith('/')
    ? (rawBase as `/${string}`)
    : (`/${rawBase}` as `/${string}`)
  : '';

export default defineConfig({
  define: {
    __APP_BASE__: JSON.stringify(basePath),
  },
  plugins: [
    tailwindcss(),
    sveltekit({
      paths: {
        base: basePath,
      },
      adapter: adapter({
        pages: 'build',
        assets: 'build',
        fallback: '404.html',
        precompress: false,
        strict: false,
      }),
    }),
  ],
  worker: {
    format: 'es',
  },
});
