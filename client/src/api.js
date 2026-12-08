const TOKEN_KEY = 'queueless_token';
const ADMIN_TOKEN_KEY = 'queueless_admin_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const adminTokenStore = {
  get: () => localStorage.getItem(ADMIN_TOKEN_KEY),
  set: (t) => localStorage.setItem(ADMIN_TOKEN_KEY, t),
  clear: () => localStorage.removeItem(ADMIN_TOKEN_KEY),
};

async function request(store, path, { method = 'GET', body } = {}) {
  const token = store.get();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check your connection and try again.'), { errors: {} });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.message || 'Something went wrong.'), {
      errors: data.errors || {},
      status: res.status,
      code: data.code,
    });
  }
  return data;
}

export function api(path, options) {
  return request(tokenStore, path, options);
}

export function adminApi(path, options) {
  return request(adminTokenStore, path, options);
}
