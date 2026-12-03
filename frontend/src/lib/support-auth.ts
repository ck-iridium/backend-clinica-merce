import { supabase } from '@/lib/supabase';

export function getSupportCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

export async function getSupportSessionContext(): Promise<{
  tenantId: string;
  authToken: string;
  userEmail: string;
  userName: string;
}> {
  const isImp = getSupportCookie('is_impersonating') === 'true';
  let tenantId = (isImp ? getSupportCookie('impersonate_tenant_id') : null) || getSupportCookie('tenant_id') || '';
  let authToken = '';
  let userEmail = '';
  let userName = '';

  try {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      const parsed = JSON.parse(userStr);
      if (!tenantId) tenantId = parsed.tenant_id || '';
      authToken = parsed.access_token || parsed.token || '';
      userEmail = parsed.email || '';
      userName = parsed.full_name || parsed.name || '';
    }
  } catch {
    // ignore storage parse error
  }

  try {
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      authToken = data.session.access_token;
    }
    if (!userEmail && data?.session?.user?.email) {
      userEmail = data.session.user.email;
    }
  } catch {
    // ignore supabase session error
  }

  return { tenantId, authToken, userEmail, userName };
}

/**
 * Elimina todas las cookies de impersonación y contexto de inquilino en el navegador.
 */
export function clearImpersonationCookies(): void {
  if (typeof document === 'undefined') return;
  const expired = 'path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  document.cookie = `is_impersonating=; ${expired}`;
  document.cookie = `impersonate_tenant_id=; ${expired}`;
  document.cookie = `impersonate_tenant_slug=; ${expired}`;
  document.cookie = `impersonate_tenant_name=; ${expired}`;
  document.cookie = `tenant_id=; ${expired}`;
  document.cookie = `tenant_slug=; ${expired}`;
}

/**
 * Resuelve la URL del panel SuperAdmin en el dominio principal de la plataforma.
 * Evita 404 cuando el usuario está en un subdominio o dominio personalizado de clínica.
 */
export function getSuperAdminUrl(): string {
  if (typeof window === 'undefined') return '/super-admin';
  const { hostname, protocol, port } = window.location;
  const host = hostname.toLowerCase();

  if (host === 'localhost' || host === 'probookia.com' || host === 'www.probookia.com') {
    return '/super-admin';
  }
  if (host.endsWith('.localhost')) {
    return `${protocol}//localhost${port ? `:${port}` : ''}/super-admin`;
  }
  return 'https://probookia.com/super-admin';
}

/**
 * Cierra el Modo Soporte limpiando las cookies de impersonación y redirige al SuperAdmin.
 */
export function exitSupportModeAndReturnToSuperAdmin(): void {
  clearImpersonationCookies();
  if (typeof window !== 'undefined') {
    window.location.href = getSuperAdminUrl();
  }
}

/**
 * Cierra la sesión completa del usuario (cookies de soporte, localStorage y Supabase Auth).
 */
export async function performFullLogout(): Promise<void> {
  clearImpersonationCookies();
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem('user');
  }
  try {
    await supabase.auth.signOut();
  } catch {
    // ignore signOut failure
  }
}

/**
 * Detecta si la sesión actual corresponde a Modo Soporte (por cookie de impersonación o rol super_admin).
 */
export async function detectSupportMode(): Promise<{
  isSupportMode: boolean;
  tenantName: string;
}> {
  const isImp = getSupportCookie('is_impersonating') === 'true';
  const rawName = getSupportCookie('impersonate_tenant_name');
  let tenantName = '';
  if (rawName) {
    try {
      tenantName = decodeURIComponent(rawName);
    } catch {
      tenantName = rawName;
    }
  }

  if (isImp) {
    return { isSupportMode: true, tenantName };
  }

  try {
    const userStr = typeof localStorage !== 'undefined' ? localStorage.getItem('user') : null;
    if (userStr) {
      const parsed = JSON.parse(userStr);
      if (parsed?.role === 'super_admin') {
        return { isSupportMode: true, tenantName };
      }
    }
  } catch {
    // ignore storage parse error
  }

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      const appRole = session.user?.app_metadata?.role;
      const userRole = session.user?.user_metadata?.role;
      if (appRole === 'super_admin' || userRole === 'super_admin') {
        return { isSupportMode: true, tenantName };
      }
      const tokenParts = session.access_token?.split('.');
      if (tokenParts && tokenParts.length === 3) {
        const payload = JSON.parse(atob(tokenParts[1]));
        const jwtRole = payload?.app_metadata?.role || payload?.user_metadata?.role;
        if (jwtRole === 'super_admin') {
          return { isSupportMode: true, tenantName };
        }
      }
    }
  } catch {
    // ignore session check error
  }

  return { isSupportMode: false, tenantName };
}
