// No Remix, API e frontend compartilham a mesma origem e a sessão viaja no
// cookie HttpOnly. VITE_API_BASE permite override para VPS/proxy separado.
const BASE = import.meta.env.VITE_API_BASE || '';

export async function apiFetch(path: string, options: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));

  if (!res.ok || data.error) {
    throw new Error(data.error || `Erro ${res.status}`);
  }

  return data;
}
