import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, tokenStore } from '../api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));
  const [suspendedMessage, setSuspendedMessage] = useState('');

  const refreshUser = useCallback(async () => {
    try {
      const d = await api('/auth/me');
      setUser(d.user);
      setSuspendedMessage('');
      return d.user;
    } catch (err) {
      if (err?.code === 'BUSINESS_SUSPENDED') {
        tokenStore.clear();
        setUser(null);
        setSuspendedMessage(err.message);
      } else if (err?.status === 401) {
        tokenStore.clear();
        setUser(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    if (!tokenStore.get()) return;
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  const authenticate = useCallback(async (path, body) => {
    setSuspendedMessage('');
    const data = await api(path, { method: 'POST', body });
    tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const updatePlan = useCallback((newPlan) => {
    setUser((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        business: {
          ...prev.business,
          subscriptionPlan: newPlan,
          subscriptionStatus: 'active',
        },
      };
    });
  }, []);

  const login = (body) => authenticate('/auth/login', body);
  const register = (body) => authenticate('/auth/register', body);
  const logout = () => {
    tokenStore.clear();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        suspendedMessage,
        clearSuspendedMessage: () => setSuspendedMessage(''),
        login,
        register,
        logout,
        refreshUser,
        updatePlan,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
