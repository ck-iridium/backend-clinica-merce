export async function startTenantImpersonation(
  tenantId: string,
  jwtToken: string,
  redirectPath: string = '/dashboard'
): Promise<{ name: string; slug: string; tenant_id: string }> {
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  const res = await fetch(`${API_URL}/super-admin/impersonate/${tenantId}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwtToken}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error('No se pudo generar el token de impersonación.');
  }

  const data = await res.json();
  if (!data.success || !data.token) {
    throw new Error('Respuesta de impersonación inválida.');
  }

  document.cookie = `is_impersonating=true; path=/; max-age=7200; sameSite=lax`;
  document.cookie = `impersonate_tenant_id=${data.tenant_id}; path=/; max-age=7200; sameSite=lax`;
  document.cookie = `impersonate_tenant_slug=${data.slug}; path=/; max-age=7200; sameSite=lax`;
  document.cookie = `impersonate_tenant_name=${encodeURIComponent(data.name)}; path=/; max-age=7200; sameSite=lax`;
  document.cookie = `tenant_id=${data.tenant_id}; path=/; max-age=7200; sameSite=lax`;
  document.cookie = `tenant_slug=${data.slug}; path=/; max-age=7200; sameSite=lax`;

  const safeTarget = redirectPath.startsWith('/dashboard') ? redirectPath : '/dashboard';
  window.location.href = safeTarget;

  return data;
}
