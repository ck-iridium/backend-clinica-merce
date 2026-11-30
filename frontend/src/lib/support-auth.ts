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
