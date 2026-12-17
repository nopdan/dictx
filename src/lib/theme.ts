const browser = typeof window !== 'undefined';
const STORAGE_KEY = 'color-scheme';

function getSystemScheme(): 'light' | 'dark' {
  if (!browser) return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getStoredScheme(): 'light' | 'dark' | null {
  if (!browser) return null;
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

function applyScheme(stored: 'light' | 'dark' | null): void {
  if (!browser) return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = stored ?? 'light dark';
  }
  const effective = stored ?? getSystemScheme();
  document.documentElement.classList.toggle('dark', effective === 'dark');
}

export function getEffectiveScheme(): 'light' | 'dark' {
  if (!browser) return 'light';
  return getStoredScheme() ?? getSystemScheme();
}

export function toggleColorScheme(): 'light' | 'dark' {
  if (!browser) return 'light';
  const system = getSystemScheme();
  const stored = getStoredScheme();
  const currentRendered = stored ?? system;
  const target: 'light' | 'dark' = currentRendered === 'dark' ? 'light' : 'dark';

  const nextStored = target === system ? null : target;
  try {
    if (nextStored) {
      localStorage.setItem(STORAGE_KEY, nextStored);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // 忽略隐私模式存储限制
  }
  applyScheme(nextStored);
  return target;
}

export function initColorSchemeSync(): () => void {
  if (!browser) return () => {};
  applyScheme(getStoredScheme());

  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      applyScheme(getStoredScheme());
    }
  };
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onMq = () => {
    if (!getStoredScheme()) applyScheme(null);
  };

  window.addEventListener('storage', onStorage);
  mq.addEventListener('change', onMq);
  return () => {
    window.removeEventListener('storage', onStorage);
    mq.removeEventListener('change', onMq);
  };
}
