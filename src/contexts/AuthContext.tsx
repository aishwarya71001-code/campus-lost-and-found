import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, firebaseSignOut, signInWithGoogle } from '../lib/firebase.ts';
import { apiRequest, getCustomSessionToken, setCustomSessionToken } from '../lib/api.ts';
import type { UserProfile } from '../shared/constants.ts';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  loginWithGoogle: () => Promise<UserProfile>;
  loginWithPassword: (email: string, password: string) => Promise<UserProfile>;
  registerStudent: (payload: {
    name: string;
    email: string;
    password: string;
    usn: string;
    department: string;
    semester: string;
  }) => Promise<UserProfile>;
  completeProfile: (payload: {
    name: string;
    usn: string;
    department: string;
    semester: string;
  }) => Promise<UserProfile>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
        requireAuthToken: true,
      });
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setCustomSessionToken(null);
        try {
          const data = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
            requireAuthToken: true,
          });
          setUser(data.user);
        } catch {
          setUser(null);
        }
      } else if (!getCustomSessionToken()) {
        setUser(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setCustomSessionToken(null);
    await signInWithGoogle();
    const data = await apiRequest<{ user: UserProfile }>('/api/auth/me', {
      requireAuthToken: true,
    });
    setUser(data.user);
    return data.user;
  }, []);

  const loginWithPassword = useCallback(async (email: string, password: string) => {
    if (auth.currentUser) {
      await firebaseSignOut();
    }
    const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setCustomSessionToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const registerStudent = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      usn: string;
      department: string;
      semester: string;
    }) => {
      if (auth.currentUser) {
        await firebaseSignOut();
      }
      const data = await apiRequest<{ user: UserProfile; token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setCustomSessionToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const completeProfile = useCallback(
    async (payload: {
      name: string;
      usn: string;
      department: string;
      semester: string;
    }) => {
      const data = await apiRequest<{ user: UserProfile }>('/api/auth/complete-profile', {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    setCustomSessionToken(null);
    setUser(null);
    if (auth.currentUser) {
      await firebaseSignOut();
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        loginWithGoogle,
        loginWithPassword,
        registerStudent,
        completeProfile,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
