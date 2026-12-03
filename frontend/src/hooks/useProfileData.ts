"use client"

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { getUserProfile, updateUserProfile, updateMyPinAction } from '@/app/actions/profile';
import { toast } from 'sonner';
import { useAuthRole } from '@/hooks/useAuthRole';
import { useFeedback } from '@/app/contexts/FeedbackContext';
import { performFullLogout } from '@/lib/support-auth';

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

export function useProfileData() {
  const router = useRouter();
  const { role, loading: loadingRole } = useAuthRole();
  const { showFeedback } = useFeedback();
  
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);

  // Form states
  const [fullName, setFullName] = useState('');
  const [pendingAvatarUrl, setPendingAvatarUrl] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [hasPin, setHasPin] = useState(false);
  const [receiveEmailAppointments, setReceiveEmailAppointments] = useState(true);
  const [receiveAgendaReminders, setReceiveAgendaReminders] = useState(true);
  
  // Loading states
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  
  // Modals
  const [showCropModal, setShowCropModal] = useState(false);
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [selectedImageForCrop, setSelectedImageForCrop] = useState('');
  
  const [browserInfo, setBrowserInfo] = useState('');

  // 1. Inicialización de datos y detección de navegador
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const ua = navigator.userAgent;
      let browserName = "Navegador";
      if (ua.match(/chrome|chromium|crios/i)) browserName = "Chrome";
      else if (ua.match(/firefox|fxios/i)) browserName = "Firefox";
      else if (ua.match(/safari/i)) browserName = "Safari";
      const os = ua.match(/Windows/i) ? "Windows" : ua.match(/Mac/i) ? "macOS" : "Dispositivo";
      setBrowserInfo(`${browserName} en ${os}`);
    }

    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) {
          router.push('/login');
          return;
        }
        setUser(session.user);

        // Cargar perfil del usuario desde Supabase
        const isImpersonating = getCookie('is_impersonating') === 'true';
        const { success, profile: profileData } = await getUserProfile(session.user.id);

        if (success && profileData) {
          setProfile(profileData);
          setFullName(profileData.full_name || (isImpersonating ? 'Soporte Técnico' : ''));
          setPendingAvatarUrl(profileData.avatar_url || null);
          setHasPin(Boolean(profileData.pin_code_hash));
          setReceiveEmailAppointments(profileData.receive_email_appointments ?? true);
          setReceiveAgendaReminders(profileData.receive_agenda_reminders ?? true);

          if (profileData.avatar_url) {
            try {
              const userStr = localStorage.getItem('user');
              if (userStr) {
                const u = JSON.parse(userStr);
                localStorage.setItem('user', JSON.stringify({ ...u, avatar_url: profileData.avatar_url }));
              }
            } catch {}
            window.dispatchEvent(new CustomEvent('profile-updated', { detail: { avatar_url: profileData.avatar_url } }));
          }
        } else if (isImpersonating) {
          const mockProfile = {
            id: session.user.id,
            full_name: `Soporte Técnico`,
            avatar_url: null,
            receive_email_appointments: true,
            receive_agenda_reminders: true
          };
          setProfile(mockProfile);
          setFullName(mockProfile.full_name);
          setPendingAvatarUrl(null);
          setReceiveEmailAppointments(true);
          setReceiveAgendaReminders(true);
        }
      } catch (err) {
        toast.error("Error al cargar el perfil");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [router]);

  // 2. Manejadores de Identidad
  const handleUpdateIdentity = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!profile) return;
    setSavingIdentity(true);
    try {
      const { success } = await updateUserProfile(profile.id, { full_name: fullName });
      if (success) {
        toast.success("Perfil actualizado con éxito");
        setProfile({ ...profile, full_name: fullName });
      }
    } finally {
      setSavingIdentity(false);
    }
  };

  // 3. Manejadores de Seguridad
  const handleUpdatePassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (password.length < 6) {
      toast.error("La contraseña debe ser más larga");
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) toast.error(error.message);
      else {
        toast.success("Contraseña actualizada");
        setPassword('');
      }
    } finally {
      setSavingPassword(false);
    }
  };

  const handleUpdatePin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPin = pin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      toast.error("El PIN debe tener exactamente 4 dígitos numéricos.");
      return;
    }
    setSavingPin(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        toast.error("Sesión expirada. Vuelve a iniciar sesión.");
        return;
      }
      const res = await updateMyPinAction(cleanPin, session.access_token);
      if (res.success) {
        toast.success("PIN de mostrador y fichaje guardado correctamente.");
        setHasPin(true);
        setPin('');
      } else {
        toast.error(res.error || "No se pudo actualizar el PIN.");
      }
    } catch (err: any) {
      toast.error(err.message || "Error al guardar el PIN.");
    } finally {
      setSavingPin(false);
    }
  };

  // 4. Manejadores de Preferencias
  const handleUpdatePreferences = async () => {
    if (!profile) return;
    setSavingPrefs(true);
    try {
      const { success } = await updateUserProfile(profile.id, { 
        receive_email_appointments: receiveEmailAppointments,
        receive_agenda_reminders: receiveAgendaReminders
      });
      if (success) toast.success("Preferencias guardadas");
    } finally {
      setSavingPrefs(false);
    }
  };

  // 5. Lógica de Avatar y Storage
  const deleteOldAvatar = async (url: string) => {
    if (!url) return;
    try {
      const urlObj = new URL(url);
      const pathParts = urlObj.pathname.split('/avatars/');
      if (pathParts.length > 1) {
        const filePath = pathParts[1];
        await supabase.storage.from('avatars').remove([filePath]);
      }
    } catch (err) {
      console.error("Error al borrar avatar antiguo:", err);
    }
  };

  const handleAvatarClick = () => {
    const isAdmin = role?.toLowerCase() === 'administrador' || role?.toLowerCase() === 'admin';
    if (isAdmin) {
      setShowMediaModal(true);
    } else {
      document.getElementById('avatar-input')?.click();
    }
  };

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImageForCrop(reader.result?.toString() || '');
      setShowCropModal(true);
    };
    reader.readAsDataURL(e.target.files[0]);
    e.target.value = ''; // Reset
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    if (!user || !profile) return;
    setShowCropModal(false);
    setUploadingAvatar(true);

    try {
      const isAdmin = role?.toLowerCase() === 'administrador' || role?.toLowerCase() === 'admin';
      if (!isAdmin && profile.avatar_url) {
        await deleteOldAvatar(profile.avatar_url);
      }

      const fileExt = 'webp';
      const filePath = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, croppedBlob);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      setPendingAvatarUrl(publicUrl);
      toast.success("Foto cargada (pulsa Guardar para aplicar)");
    } catch (err: any) {
      toast.error(err.message || "Error al actualizar avatar");
    } finally {
      setUploadingAvatar(false);
      setSelectedImageForCrop('');
    }
  };

  const handleRemoveAvatar = async () => {
    if (!profile || !profile.avatar_url) return;
    const isAdmin = role?.toLowerCase() === 'administrador' || role?.toLowerCase() === 'admin';

    const performRemove = async () => {
      setUploadingAvatar(true);
      try {
        if (!isAdmin && profile.avatar_url) {
          await deleteOldAvatar(profile.avatar_url);
        }
        setPendingAvatarUrl(null);
        toast.info(isAdmin ? "Foto marcada para quitar" : "Foto marcada para eliminar");
      } catch (err) {
        toast.error("Error al procesar la solicitud");
      } finally {
        setUploadingAvatar(false);
      }
    };

    if (isAdmin) {
      performRemove();
    } else {
      showFeedback({
        type: 'confirm',
        title: 'Eliminar Foto',
        message: '¿Estás seguro de que quieres eliminar tu foto de perfil? Esta acción es irreversible.',
        confirmText: 'Sí, eliminar',
        cancelText: 'Cancelar',
        onConfirm: performRemove
      });
    }
  };

  const handleMediaSelected = async (url: string) => {
    if (!profile) return;
    try {
      setPendingAvatarUrl(url);
      toast.success("Imagen de galería seleccionada");
    } catch (err) {
      toast.error("Error al actualizar avatar");
    } finally {
      setShowMediaModal(false);
    }
  };

  return {
    // Data & Identity
    user,
    profile: { ...profile, avatar_url: pendingAvatarUrl },
    role,
    loading: loading || loadingRole,
    fullName,
    setFullName,
    browserInfo,
    
    // Security
    password,
    setPassword,
    pin,
    setPin,
    hasPin,
    
    // Preferences
    receiveEmailAppointments,
    setReceiveEmailAppointments,
    receiveAgendaReminders,
    setReceiveAgendaReminders,
    
    // Loading States
    savingIdentity,
    savingPassword,
    savingPin,
    savingPrefs,
    uploadingAvatar,
    
    // Modals & Media
    showCropModal,
    setShowCropModal,
    showMediaModal,
    setShowMediaModal,
    selectedImageForCrop,
    setSelectedImageForCrop,
    
    // Actions
    handleUpdatePassword,
    handleUpdatePin,
    handleAvatarClick,
    onFileSelected,
    handleCropComplete,
    handleRemoveAvatar,
    handleMediaSelected,
    handleLogout: async () => { await performFullLogout(); window.location.href = '/login'; },
    handleSaveAll: async () => {
      if (!user) return;
      setSavingPrefs(true);
      try {
        const { success, error } = await updateUserProfile(user.id, { 
          full_name: fullName,
          avatar_url: pendingAvatarUrl,
          receive_email_appointments: receiveEmailAppointments,
          receive_agenda_reminders: receiveAgendaReminders
        });
        
        if (success) {
          toast.success("Cambios guardados correctamente");
          // Actualizamos el objeto profile para resetear isDirty
          setProfile({ 
            ...profile, 
            id: user.id,
            full_name: fullName,
            avatar_url: pendingAvatarUrl,
            receive_email_appointments: receiveEmailAppointments,
            receive_agenda_reminders: receiveAgendaReminders
          });
          try {
            const userStr = localStorage.getItem('user');
            if (userStr) {
              const u = JSON.parse(userStr);
              localStorage.setItem('user', JSON.stringify({ ...u, avatar_url: pendingAvatarUrl, full_name: fullName }));
            }
          } catch {}
          window.dispatchEvent(new CustomEvent('profile-updated', { detail: { avatar_url: pendingAvatarUrl, full_name: fullName } }));
        } else {
          toast.error(error || "No se pudieron guardar los cambios");
        }
      } catch (err: any) {
        toast.error("Error crítico al guardar: " + err.message);
      } finally {
        setSavingPrefs(false);
      }
    },
    isDirty: fullName !== (profile?.full_name || '') || 
             pendingAvatarUrl !== (profile?.avatar_url || null) ||
             receiveEmailAppointments !== (profile?.receive_email_appointments ?? true) || 
             receiveAgendaReminders !== (profile?.receive_agenda_reminders ?? true),
    resolvedTenantId: getCookie('impersonate_tenant_id') || getCookie('tenant_id') || ''
  };
}
