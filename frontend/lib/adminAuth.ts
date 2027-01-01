'use client';

import { BACKEND_URL } from '@/lib/portalConfig';

const AUTH_STORAGE_KEY = 'campus-scholar-admin-session-v1';

// Default seed credentials for initial local setup only.
// Actual authentication checks the bcrypt hash stored in MySQL (journalpublication.users).
export const DEMO_ADMIN = {
  email: 'admin@mcc.edu.in',
  password: 'admin123',
  name: 'Site Administrator',
};

export interface AdminSession {
  email: string;
  name: string;
  loggedInAt: string;
}

export function getAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AdminSession;
  } catch {
    return null;
  }
}

export async function loginAdmin(
  email: string,
  password: string
): Promise<{
  ok: boolean;
  error?: string;
}> {
  const normalized = email.trim().toLowerCase();

  try {
    const res = await fetch(`${BACKEND_URL}/api/admin/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ email: normalized, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || 'Invalid administrator email or password.',
      };
    }

    const session: AdminSession = {
      email: data.admin?.email || normalized,
      name: data.admin?.name || DEMO_ADMIN.name,
      loggedInAt: new Date().toISOString(),
    };
    try {
      window.sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    } catch {
      return { ok: false, error: 'Browser session storage is unavailable.' };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        'Cannot reach backend server on http://localhost:5000. Start it with "npm start" inside backend/.',
    };
  }
}

export function logoutAdmin() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore.
  }
}
