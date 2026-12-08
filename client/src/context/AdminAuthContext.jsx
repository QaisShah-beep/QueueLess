import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { adminApi, adminTokenStore } from '../api.js';

const AdminAuthContext = createContext(null);
export const useAdminAuth = () => useContext(AdminAuthContext);

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(Boolean(adminTokenStore.get()));

  const refreshAdmin = useCallback(async () => {
    try {
      const d = await adminApi('/admin/me');
      setAdmin(d.admin);
      return d.admin;
    } catch {
      adminTokenStore.clear();
      setAdmin(null);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!adminTokenStore.get()) return;
    refreshAdmin().finally(() => setLoading(false));
  }, [refreshAdmin]);

  const login = useCallback(async (body) => {
    const data = await adminApi('/admin/login', { method: 'POST', body });
    adminTokenStore.set(data.token);
    setAdmin(data.admin);
    return data.admin;
  }, []);

  const logout = useCallback(() => {
    adminTokenStore.clear();
    setAdmin(null);
  }, []);

  return (
    <AdminAuthContext.Provider value={{ admin, loading, login, logout, refreshAdmin }}>
      {children}
    </AdminAuthContext.Provider>
  );
}
