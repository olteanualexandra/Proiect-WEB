import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, errorMessage } from './api';

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadSession = async () => {
      try {
        const response = await api.get('/auth/me');
        setSession(response.data);
      } catch {
        setSession(null);
      } finally {
        setIsLoading(false);
      }
    };
    loadSession();
  }, []);

  // Daca serverul raspunde 401 (sesiune expirata / cont sters), revenim la login.
  useEffect(() => {
    const id = api.interceptors.response.use(
      (response) => response,
      (error) => {
        const isAuthRoute = error.config?.url?.startsWith('/auth/');
        if (error.response?.status === 401 && !isAuthRoute) {
          setSession(null);
        }
        return Promise.reject(error);
      }
    );
    return () => api.interceptors.response.eject(id);
  }, []);

  const login = useCallback(async (organization, email, password) => {
    try {
      const response = await api.post('/auth/login', { organization, email, password });
      setSession(response.data);
    } catch (error) {
      throw new Error(errorMessage(error, 'Autentificarea a eșuat.'));
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setSession(null);
    }
  }, []);

  const value = useMemo(() => ({
    user: session?.user || null,
    organization: session?.organization || null,
    isAdmin: session?.user?.role === 'admin',
    isLoading,
    login,
    logout
  }), [session, isLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
