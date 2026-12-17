declare const __APP_BASE__: string | undefined;

/**
 * 解析 static/ 下的静态资源 URL（兼容主线程、Web Worker、根路径与子路径部署）。
 * 注意：SvelteKit 生产构建下 Vite 的 import.meta.env.BASE_URL 为 './'，
 * 在 _app/immutable/workers/*.js 中直接使用会导致相对路径解析到 /_app/immutable/workers/assets/* 而 404，
 * 因此必须使用构建期注入的 __APP_BASE__（或从 Worker pathname 的 /_app/ 前缀反推）。
 */
export function resolveStaticAssetUrl(assetPath: string): string {
  const clean = assetPath.replace(/^\/+/, '');
  const base = typeof __APP_BASE__ === 'string' ? __APP_BASE__.replace(/\/+$/, '') : '';
  if (base) {
    return `${base}/${clean}`;
  }
  if (typeof self !== 'undefined' && typeof self.location?.pathname === 'string') {
    const idx = self.location.pathname.indexOf('/_app/');
    if (idx > 0) {
      return `${self.location.pathname.slice(0, idx)}/${clean}`;
    }
  }
  return `/${clean}`;
}
