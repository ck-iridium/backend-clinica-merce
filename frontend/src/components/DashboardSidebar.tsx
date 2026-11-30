'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard, Users, Sparkles,
  Ticket, Receipt, CalendarDays, Settings,
  Database, Image as ImageIcon, Globe, Tag,
  ShieldCheck, User, LogOut, Search, ChevronRight,
  MoreHorizontal, Briefcase, FileText, CreditCard, MapPin, Clock, ShieldAlert,
  QrCode, Lock, LifeBuoy
} from 'lucide-react';
import { getSupportSessionContext } from '@/lib/support-auth';

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}
import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { useAuthRole } from '@/hooks/useAuthRole';
import { Skeleton } from '@/components/ui/skeleton';
import { useAIImage } from '@/app/contexts/AIImageContext';
import { toast } from 'sonner';
import { useLanguage } from '@/app/contexts/LanguageContext';
import { useIsMac } from '@/hooks/useIsMac';


interface DashboardSidebarProps {
  clinicName: string;
  logoUrl: string | null;
  enableCounterMode?: boolean;
  enableTimeClock?: boolean;
}

export const navLinks = [
  { href: '/dashboard/pos', label: 'Venta Rápida', icon: Tag, style: 'accent' },
  { href: '/dashboard', label: 'Inicio', icon: LayoutDashboard, style: 'normal', exact: true },
  { href: '/dashboard/clients', label: 'Clientes', icon: Users, style: 'normal' },
  { href: '/dashboard/team', label: 'Equipo', icon: ShieldCheck, style: 'normal' },
  { href: '/dashboard/locations', label: 'Sedes', icon: MapPin, style: 'normal' },
  { href: '/dashboard/services', label: 'Servicios', icon: Sparkles, style: 'normal' },
  { href: '/dashboard/vouchers', label: 'Bonos', icon: Ticket, style: 'normal' },
  { href: '/dashboard/invoices', label: 'Facturas', icon: Receipt, style: 'normal' },
  { href: '/dashboard/calendar', label: 'Agenda', icon: CalendarDays, style: 'normal' },
  { href: '/dashboard/my-schedule', label: 'Mi Horario', icon: Clock, style: 'normal' },
  { href: '/dashboard/settings', label: 'Ajustes Generales', icon: Settings, style: 'normal' },
  { href: '/dashboard/media', label: 'Galería de Medios', icon: ImageIcon, style: 'highlight' },
  { href: '/dashboard/cms', label: 'Editor Web (CMS)', icon: Globe, style: 'highlight' },
];

export default function DashboardSidebar({ 
  clinicName, 
  logoUrl,
  enableCounterMode: initialCounterMode = false,
  enableTimeClock: initialTimeClock = true
}: DashboardSidebarProps) {
  const { t, language, setLanguage } = useLanguage();
  const isMac = useIsMac();
  const [counterModeActive, setCounterModeActive] = useState<boolean>(initialCounterMode);
  const [timeClockActive, setTimeClockActive] = useState<boolean>(initialTimeClock);

  useEffect(() => {
    setCounterModeActive(initialCounterMode);
  }, [initialCounterMode]);

  useEffect(() => {
    setTimeClockActive(initialTimeClock);
  }, [initialTimeClock]);

  useEffect(() => {
    const handleSettingsUpdated = (e: any) => {
      if (e?.detail) {
        if (typeof e.detail.enable_counter_mode !== 'undefined') {
          setCounterModeActive(Boolean(e.detail.enable_counter_mode));
        }
        if (typeof e.detail.enable_time_clock !== 'undefined') {
          setTimeClockActive(e.detail.enable_time_clock !== false);
        }
      }
    };
    window.addEventListener('settings_updated', handleSettingsUpdated);
    return () => {
      window.removeEventListener('settings_updated', handleSettingsUpdated);
    };
  }, []);

  const getTranslatedLabel = (href: string, fallback: string) => {
    switch (href) {
      case '/dashboard/pos': return t('dashboard.menu.pos');
      case '/dashboard': return t('dashboard.menu.home');
      case '/dashboard/clients': return t('dashboard.menu.clients');
      case '/dashboard/team': return t('dashboard.menu.team');
      case '/dashboard/locations': return t('dashboard.menu.locations') || 'Sedes';
      case '/dashboard/services': return t('dashboard.menu.services');
      case '/dashboard/vouchers': return t('dashboard.menu.vouchers');
      case '/dashboard/invoices': return t('dashboard.menu.invoices');
      case '/dashboard/calendar': return t('dashboard.menu.calendar');
      case '/dashboard/my-schedule': return t('dashboard.menu.my_schedule') || 'Mi Horario';
      case '/dashboard/settings': return t('dashboard.menu.settings');
      case '/dashboard/media': return t('dashboard.menu.media');
      case '/dashboard/cms': return t('dashboard.menu.cms');
      default: return fallback;
    }
  };

  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isDesktopExpanded, setIsDesktopExpanded] = useState(false);
  const [planType, setPlanType] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [isEmbedded, setIsEmbedded] = useState(false);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [impersonateTenantName, setImpersonateTenantName] = useState('');
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);

  useEffect(() => {
    let active = true;
    const fetchUnreadSupport = async () => {
      try {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const { tenantId, authToken } = await getSupportSessionContext();
        if (!tenantId || !authToken) return;
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
        const res = await fetch(`${apiUrl}/api/support/tickets/unread-count`, {
          headers: {
            'X-Tenant-ID': tenantId,
            Authorization: `Bearer ${authToken}`,
          },
        });
        if (res.ok && active) {
          const data = await res.json();
          setUnreadSupportCount(Number(data?.unread_count || 0));
        }
      } catch {
        // silent poll failure
      }
    };

    fetchUnreadSupport();
    const onUpdated = () => fetchUnreadSupport();
    window.addEventListener('support-tickets-updated', onUpdated);
    const interval = setInterval(fetchUnreadSupport, 60000);
    return () => {
      active = false;
      window.removeEventListener('support-tickets-updated', onUpdated);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      setIsEmbedded(window.self !== window.top || window.location.search.includes('embedded=true'));
    }
    const isImp = getCookie('is_impersonating') === 'true';
    if (isImp) {
      setIsImpersonating(true);
      const tName = getCookie('impersonate_tenant_name') || 'Clínica';
      setImpersonateTenantName(decodeURIComponent(tName));
    }
  }, []);

  const handleExitImpersonation = () => {
    document.cookie = "is_impersonating=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    document.cookie = "impersonate_tenant_id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    document.cookie = "impersonate_tenant_slug=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    document.cookie = "impersonate_tenant_name=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    document.cookie = "tenant_id=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    document.cookie = "tenant_slug=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    window.location.href = '/super-admin';
  };

  useEffect(() => {
    // 1. Intentar leer rápido de localStorage
    try {
      const userStr = localStorage.getItem('user');
      if (userStr) {
        const userObj = JSON.parse(userStr);
        if (userObj.plan_type) {
          setPlanType(userObj.plan_type.toLowerCase());
        }
      }
    } catch (e) {
      console.warn(e);
    }

    // 2. Fetch de la API para asegurar frescura de los datos
    async function fetchPlan() {
      try {
        const userSession = localStorage.getItem('user');
        let tenantId = getCookie('tenant_id') || '';
        let authToken = '';
        
        if (userSession) {
          try {
            const parsed = JSON.parse(userSession);
            if (!tenantId) {
              tenantId = parsed.tenant_id || '';
            }
            authToken = parsed.access_token || parsed.token || '';
          } catch (e) {
            console.error("Error parsing user session in Sidebar:", e);
          }
        }

        if (!tenantId) return;

        const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
        const res = await fetch(`${API_URL}/settings/limits`, {
          headers: {
            'X-Tenant-ID': tenantId,
            'Authorization': authToken ? `Bearer ${authToken}` : '',
          }
        });
        if (res.ok) {
          const limitsData = await res.json();
          const pType = limitsData.plan_type?.toLowerCase() || 'free';
          setPlanType(pType);
          
          const userStr = localStorage.getItem('user');
          if (userStr) {
            const userObj = JSON.parse(userStr);
            if (userObj.plan_type !== pType) {
              localStorage.setItem('user', JSON.stringify({ ...userObj, plan_type: pType }));
            }
          }
        }
      } catch (err) {
        console.error("Error al obtener límites de plan en Sidebar:", err);
      }
    }
    fetchPlan();
  }, []);
  const pathname = usePathname();
  const router = useRouter();
  const { role, userName: authUserName, loading } = useAuthRole();
  const [searchOpen, setSearchOpen] = useState(false);
  const [userName, setUserName] = useState<string>('');

  useEffect(() => {
    if (authUserName) {
      setUserName(authUserName);
    }
  }, [authUserName]);

  // Keyboard shortcut for search (Ctrl+K)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);



  const handleLogout = () => {
    localStorage.removeItem('user');
    router.push('/login');
  };

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isMobileOpen]);



  const isActive = (href: string, exact?: boolean) => {
    if (exact) return pathname === href;
    return pathname.startsWith(href) && href !== '/dashboard';
  };

  const NavItems = () => {
    const { isGenerating } = useAIImage();

    const handleProtectedNavigation = (e: React.MouseEvent, href: string) => {
      if (isGenerating) {
        e.preventDefault();
        toast.warning("Espera a que la IA termine antes de salir de la edición.");
        return;
      }
      router.push(href);
    };

    const localFallbackRole = mounted ? (() => {
      try {
        const u = localStorage.getItem('user');
        return u ? JSON.parse(u).role : null;
      } catch { return null; }
    })() : null;

    const effectiveRole = (role || localFallbackRole || 'admin')?.toLowerCase();

    if (!mounted || (loading && !role && !localFallbackRole)) {
      return (
        <div className="flex flex-col gap-3 w-full px-3 py-2 animate-in fade-in duration-500">
          {Array(6).fill(0).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-2xl bg-stone-900/40" />
          ))}
        </div>
      );
    }

    const currentRole = effectiveRole;
    const isRecepcion = currentRole === 'recepción' || currentRole === 'recepcion';
    const isAdmin = currentRole === 'administrador' || currentRole === 'admin' || currentRole === 'owner' || currentRole === 'titular';

    // Definición de grupos dinámica según el rol para evitar redundancias
    const directLinksHrefs = [
      '/dashboard/pos', 
      '/dashboard', 
      '/dashboard/calendar', 
      '/dashboard/clients', 
      '/dashboard/invoices',
      '/dashboard/my-schedule',
      ...(isRecepcion ? ['/dashboard/vouchers'] : []) // Solo Recepción ve Bonos fuera
    ];

    const gestionLinksHrefs = [
      '/dashboard/team', 
      '/dashboard/locations',
      '/dashboard/services', 
      ...(isAdmin ? ['/dashboard/vouchers'] : []) // Admin sigue viendo Bonos en Gestión
    ];

    const configLinksHrefs = ['/dashboard/settings', '/dashboard/media', '/dashboard/cms'];

    const directLinks = navLinks.filter(link => directLinksHrefs.includes(link.href));
    const gestionLinks = navLinks.filter(link => gestionLinksHrefs.includes(link.href));
    const configLinks = navLinks.filter(link => configLinksHrefs.includes(link.href));

    // Filtrado por roles para cada grupo
    const filterByRole = (links: typeof navLinks) => {
      return links.filter(link => {
        // --- RESTRICCIÓN PLAN INDIVIDUAL (BASIC): Facturas oficiales y Bonos son exclusivos de Plan Pro y Elite ---
        if (planType === 'basic' && (link.href === '/dashboard/invoices' || link.href === '/dashboard/vouchers')) {
          return false;
        }

        if (isAdmin) return true;

        if (isRecepcion) {
          // Recepción NO ve: Equipo, Sedes, Servicios, Ajustes, Media, CMS, Mi Horario
          const restricted = [
            '/dashboard/team', '/dashboard/settings', 
            '/dashboard/cms', '/dashboard/services', '/dashboard/media', 
            '/dashboard/locations', '/dashboard/my-schedule'
          ];
          return !restricted.includes(link.href);
        }

        if (currentRole === 'especialista') {
          const allowed = ['/dashboard', '/dashboard/calendar', '/dashboard/clients', '/dashboard/my-schedule'];
          return allowed.includes(link.href);
        }
        return false;
      });
    };

    const filteredDirect = filterByRole(directLinks);
    const filteredGestion = filterByRole(gestionLinks);
    const filteredConfig = filterByRole(configLinks);

    return (
      <div className="flex flex-col gap-2 w-full relative z-10 px-3 dashboard-sidebar-nav">
        {/* 1. GlobalSearch (Lupa) */}
        <button
          onClick={() => {
            if (isGenerating) {
              toast.warning("No puedes buscar mientras se genera la imagen.");
              return;
            }
            setSearchOpen(true);
          }}
          className={`w-full group/item relative flex items-center justify-center rounded-2xl p-3.5 transition-all duration-200 text-stone-500 hover:bg-stone-900 hover:text-white border border-transparent hover:border-stone-800 mb-2 dashboard-sidebar-nav-item ${isGenerating ? 'opacity-30 grayscale cursor-not-allowed' : ''}`}
        >
          <Search size={22} strokeWidth={1.5} />
          <span className="absolute left-full top-1/2 -translate-y-1/2 ml-5 px-4 py-2 bg-stone-900 text-white text-[12px] font-bold rounded-xl opacity-0 invisible group-hover/item:opacity-100 group-hover/item:visible transition-all duration-300 whitespace-nowrap z-[110] shadow-2xl border border-stone-800 translate-x-[-15px] group-hover/item:translate-x-0 pointer-events-none flex items-center gap-2">
            <span>{t('dashboard.menu.search_placeholder') || 'Buscar...'}</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white/10 text-stone-300 rounded border border-white/20">{isMac ? '⌘K' : 'Ctrl+K'}</kbd>
          </span>
        </button>

        {/* 2-6. Accesos Directos */}
        {filteredDirect.map((link) => {
          const active = isActive(link.href, link.exact);
          const Icon = link.href === '/dashboard/invoices' ? FileText : link.icon;

          let containerClasses = "";
          let iconClasses = "transition-all duration-300 ";

          if (active) {
            containerClasses = "bg-stone-800 text-white shadow-lg";
            iconClasses += "text-white";
          } else {
            containerClasses = "text-stone-500 hover:bg-stone-900 hover:text-white";
            iconClasses += "text-stone-500 group-hover:text-white";
          }

          if (link.style === 'accent' && !active) {
            containerClasses += " border border-stone-800 mb-2";
          }

          return (
            <Link
              key={link.href}
              href={link.href}
              onClick={(e) => {
                if (isGenerating) {
                  e.preventDefault();
                  toast.warning("Espera a que la IA termine antes de salir.");
                }
              }}
              className={`group/item relative flex items-center justify-center rounded-2xl p-3.5 transition-all duration-200 ${containerClasses} dashboard-sidebar-nav-item ${isGenerating ? 'opacity-30 grayscale cursor-not-allowed' : ''}`}
            >
              <div className="flex-shrink-0 flex items-center justify-center">
                <Icon size={22} className={iconClasses} strokeWidth={active ? 2.5 : 1.5} />
              </div>
              <span className="absolute left-full top-1/2 -translate-y-1/2 ml-5 px-4 py-2 bg-stone-800 text-white text-[12px] font-black uppercase tracking-[0.15em] rounded-xl opacity-0 invisible group-hover/item:opacity-100 group-hover/item:visible transition-all duration-300 whitespace-nowrap z-[110] shadow-2xl border border-stone-700 translate-x-[-15px] group-hover/item:translate-x-0 pointer-events-none">
                {getTranslatedLabel(link.href, link.label)}
              </span>
              {active && (
                <div className="absolute -left-1 w-1.5 h-6 bg-[#FF6B00] rounded-r-full shadow-[0_0_12px_rgba(255,107,0,0.7)]"></div>
              )}
            </Link>
          );
        })}

        {/* Grupo 'Gestión' Flyout */}
        {filteredGestion.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button disabled={isGenerating} className={`group/item relative flex items-center justify-center rounded-2xl p-3.5 transition-all duration-200 ${filteredGestion.some(l => isActive(l.href)) ? 'bg-stone-800 text-white shadow-lg' : 'text-stone-500 hover:bg-stone-900 hover:text-white'} dashboard-sidebar-nav-item ${isGenerating ? 'opacity-30 grayscale cursor-not-allowed' : ''}`}>
                <div className="flex-shrink-0 flex items-center justify-center">
                  <Briefcase size={22} strokeWidth={1.5} />
                </div>
                <span className="absolute left-full top-1/2 -translate-y-1/2 ml-5 px-4 py-2 bg-stone-800 text-white text-[12px] font-black uppercase tracking-[0.15em] rounded-xl opacity-0 invisible group-hover/item:opacity-100 group-hover/item:visible transition-all duration-300 whitespace-nowrap z-[110] shadow-2xl border border-stone-700 translate-x-[-15px] group-hover/item:translate-x-0 pointer-events-none">
                  {t('dashboard.menu.management')}
                </span>
                {filteredGestion.some(l => isActive(l.href)) && (
                  <div className="absolute -left-1 w-1.5 h-6 bg-[#FF6B00] rounded-r-full shadow-[0_0_12px_rgba(255,107,0,0.7)]"></div>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="right" className="w-56 ml-4 rounded-[1.5rem] bg-stone-900 border-stone-800 text-white shadow-2xl p-2 animate-in slide-in-from-left-2 duration-200">
              <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-stone-500 px-4 py-3">
                {t('dashboard.menu.management')}
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-stone-800" />
              {filteredGestion.map((link) => {
                const Icon = link.icon;
                const active = isActive(link.href);
                return (
                  <DropdownMenuItem
                    key={link.href}
                    onClick={(e) => handleProtectedNavigation(e, link.href)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer ${active ? 'bg-stone-800 text-white' : 'text-stone-400'}`}
                  >
                    <Icon size={18} strokeWidth={active ? 2.5 : 1.5} />
                    <span className="font-bold text-sm">{getTranslatedLabel(link.href, link.label)}</span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Grupo 'Configuración' Flyout (Admin Only) */}
        {filteredConfig.length > 0 && isAdmin && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className={`group/item relative flex items-center justify-center rounded-2xl p-3.5 transition-all duration-200 ${filteredConfig.some(l => isActive(l.href)) ? 'bg-stone-800 text-white shadow-lg' : 'text-stone-500 hover:bg-stone-900 hover:text-white'} dashboard-sidebar-nav-item`}>
                <div className="flex-shrink-0 flex items-center justify-center">
                  <Settings size={22} strokeWidth={1.5} />
                </div>
                <span className="absolute left-full top-1/2 -translate-y-1/2 ml-5 px-4 py-2 bg-stone-800 text-white text-[12px] font-black uppercase tracking-[0.15em] rounded-xl opacity-0 invisible group-hover/item:opacity-100 group-hover/item:visible transition-all duration-300 whitespace-nowrap z-[110] shadow-2xl border border-stone-700 translate-x-[-15px] group-hover/item:translate-x-0 pointer-events-none">
                  {t('dashboard.menu.configuration')}
                </span>
                {filteredConfig.some(l => isActive(l.href)) && (
                  <div className="absolute -left-1 w-1.5 h-6 bg-[#FF6B00] rounded-r-full shadow-[0_0_12px_rgba(255,107,0,0.7)]"></div>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="right" className="w-56 ml-4 rounded-[1.5rem] bg-stone-900 border-stone-800 text-white shadow-2xl p-2 animate-in slide-in-from-left-2 duration-200">
              <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-stone-500 px-4 py-3">
                {t('dashboard.menu.configuration')}
              </DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-stone-800" />
              {filteredConfig.map((link) => {
                const Icon = link.icon;
                const active = isActive(link.href);
                return (
                  <DropdownMenuItem
                    key={link.href}
                    onClick={() => router.push(link.href)}
                    className={`flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer ${active ? 'bg-stone-800 text-white' : 'text-stone-400'}`}
                  >
                    <Icon size={18} strokeWidth={active ? 2.5 : 1.5} />
                    <span className="font-bold text-sm">{getTranslatedLabel(link.href, link.label)}</span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    );
  };

  if (isEmbedded) {
    return null;
  }

  return (
    <>

      {/* ─── Desktop Sidebar (SaaS Deep Dark Style) ─── */}
      <aside className="hidden md:block sticky top-0 h-screen z-[100] print:hidden shrink-0">
        {/* Actual fixed sidebar */}
        <div className="w-20 h-full bg-stone-950 border-r border-stone-800 flex flex-col py-8 shadow-2xl overflow-visible dashboard-sidebar-container">

          {/* Logo Area - Isotype Only */}
          <div className="flex items-center justify-center mb-10 px-4 dashboard-sidebar-logo">
            <div className="flex-shrink-0 w-12 h-12 rounded-2xl bg-gradient-to-br from-stone-800 to-stone-950 border border-stone-700/60 flex items-center justify-center shadow-lg shadow-black/40 overflow-hidden">
              {logoUrl ? (
                <img src={logoUrl} alt={clinicName} className="w-full h-full object-cover" />
              ) : (
                <span className="font-serif italic text-2xl font-bold text-[#FF6B00] drop-shadow-[0_0_8px_rgba(255,107,0,0.6)] select-none">
                  {clinicName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-visible flex flex-col">
            <NavItems />
          </div>

          {/* Utilities & User Section Bottom */}
          <div className="px-3 mt-auto pt-4 border-t border-stone-900/50 space-y-2 dashboard-sidebar-bottom">
            {/* Notifications Slot */}
            <div className="flex justify-center">
              <NotificationCenter isMobile={false} />
            </div>

            {/* QR Fichaje Mostrador */}
            {timeClockActive && (
              <div className="flex justify-center">
                <button
                  type="button"
                  id="sidebar-counter-qr-btn"
                  onClick={() => window.dispatchEvent(new CustomEvent('open_counter_qr'))}
                  title="Fichar con Móvil (QR)"
                  className="w-10 h-10 flex items-center justify-center rounded-2xl text-stone-500 hover:text-[#FF6B00] hover:bg-stone-900 transition-all outline-none active:scale-95 cursor-pointer"
                >
                  <QrCode size={19} strokeWidth={1.75} />
                </button>
              </div>
            )}

            {/* Bloquear Mostrador Manualmente */}
            {counterModeActive && (
              <div className="flex justify-center">
                <button
                  type="button"
                  id="sidebar-counter-lock-btn"
                  onClick={() => window.dispatchEvent(new CustomEvent('lock_counter'))}
                  title="Bloquear Mostrador (PIN)"
                  className="w-10 h-10 flex items-center justify-center rounded-2xl text-stone-500 hover:text-white hover:bg-stone-900 transition-all outline-none active:scale-95 cursor-pointer"
                >
                  <Lock size={18} strokeWidth={1.75} />
                </button>
              </div>
            )}

            {/* Acceso directo a Mesa de Ayuda & Sugerencias */}
            <div className="flex justify-center">
              <Link
                href="/dashboard/support"
                title="Mesa de Ayuda & Sugerencias"
                className={`group/item relative w-10 h-10 flex items-center justify-center rounded-2xl transition-all outline-none active:scale-95 ${
                  pathname?.startsWith('/dashboard/support')
                    ? 'bg-stone-800 text-white shadow-md'
                    : 'text-stone-500 hover:text-white hover:bg-stone-900'
                }`}
              >
                <LifeBuoy size={19} strokeWidth={1.75} />
                {unreadSupportCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF6B00] opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF6B00] border border-stone-950" />
                  </span>
                )}
                <span className="absolute left-full top-1/2 -translate-y-1/2 ml-5 px-3.5 py-2 bg-stone-900 text-white text-[11px] font-bold rounded-xl opacity-0 invisible group-hover/item:opacity-100 group-hover/item:visible transition-all duration-200 whitespace-nowrap z-[110] shadow-2xl border border-stone-800 pointer-events-none">
                  Mesa de Ayuda {unreadSupportCount > 0 ? `(${unreadSupportCount})` : ''}
                </span>
              </Link>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  title={isImpersonating ? `Modo Soporte Activo: ${impersonateTenantName} (Clic para opciones)` : (userName || 'Perfil')}
                  className={`w-full flex items-center justify-center p-3 rounded-2xl transition-all outline-none relative dashboard-sidebar-bottom-item ${
                    isImpersonating
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 hover:bg-amber-500/30 hover:text-amber-300 shadow-[0_0_15px_rgba(212,175,55,0.25)]'
                      : 'text-stone-500 hover:bg-stone-900 hover:text-white'
                  }`}
                >
                  {isImpersonating ? (
                    <>
                      <ShieldAlert size={22} className="text-amber-400 animate-pulse" />
                      <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 border border-stone-950"></span>
                      </span>
                    </>
                  ) : (
                    <User size={22} strokeWidth={1.5} />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="right" className="w-64 ml-4 rounded-[1.5rem] bg-stone-900 border-stone-800 text-white shadow-2xl p-2 animate-in slide-in-from-left-2 duration-200">
                {isImpersonating && (
                  <>
                    <div className="p-3 bg-gradient-to-b from-amber-500/15 to-amber-500/5 border border-amber-500/30 rounded-2xl mb-2 space-y-2.5">
                      <div className="flex items-center gap-2">
                        <span className="relative flex h-2 w-2">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                        </span>
                        <ShieldAlert size={14} className="text-amber-400 shrink-0" />
                        <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                          Modo Soporte Activo
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-stone-400 block font-medium">Clínica actual:</span>
                        <p className="font-bold text-white truncate font-serif text-xs mt-0.5">{impersonateTenantName}</p>
                      </div>
                      <button
                        onClick={handleExitImpersonation}
                        className="w-full flex items-center justify-center gap-2 bg-[#FF6B00] hover:bg-[#EA5E00] text-white font-sans font-bold text-[11px] uppercase tracking-wider py-2 px-3 rounded-xl transition-all shadow-md active:scale-95 cursor-pointer"
                      >
                        <LogOut size={13} strokeWidth={2.5} />
                        <span>Salir y Volver</span>
                      </button>
                    </div>
                    <DropdownMenuSeparator className="bg-stone-800" />
                  </>
                )}
                <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-stone-500 px-4 py-3 flex items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-white text-xs font-bold leading-tight truncate max-w-[110px]">{userName || 'Usuario'}</span>
                    <span className="text-stone-500 text-[9px] leading-none truncate max-w-[110px]">{role || 'Personal'}</span>
                  </div>
                  {planType && (
                    <span className="bg-orange-500/15 text-orange-400 text-[8px] font-black uppercase tracking-widest px-2 py-1 rounded-md border border-orange-500/20 flex items-center gap-1 select-none shrink-0">
                      {planType === 'gold' ? 'Plan Gold' : planType === 'pro' ? 'Plan Pro' : planType === 'basic' ? 'Plan Básico' : 'Plan Demo'}
                    </span>
                  )}
                </DropdownMenuLabel>
                <DropdownMenuSeparator className="bg-stone-800" />
                {timeClockActive && (
                  <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('open_counter_qr'))} className="flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer text-[#FF6B00]">
                    <QrCode size={16} />
                    <span className="font-bold text-sm">Fichar con Móvil (QR)</span>
                  </DropdownMenuItem>
                )}
                {counterModeActive && (
                  <DropdownMenuItem onClick={() => window.dispatchEvent(new CustomEvent('lock_counter'))} className="flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer text-stone-300">
                    <Lock size={16} />
                    <span className="font-bold text-sm">Bloquear Mostrador (PIN)</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => router.push('/dashboard/profile')} className="flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer">
                  <User size={16} />
                  <span className="font-bold text-sm">{t('dashboard.menu.profile')}</span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/dashboard/support')} className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer">
                  <span className="flex items-center gap-3">
                    <LifeBuoy size={16} />
                    <span className="font-bold text-sm">Mesa de Ayuda</span>
                  </span>
                  {unreadSupportCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FF6B00] text-white text-[10px] font-bold">
                      {unreadSupportCount}
                    </span>
                  )}
                </DropdownMenuItem>
                {(role?.toLowerCase() === 'admin' || role?.toLowerCase() === 'administrador') && (
                  <DropdownMenuItem onClick={() => router.push('/dashboard/settings?tab=subscription')} className="flex items-center gap-3 px-4 py-3 rounded-xl focus:bg-stone-800 focus:text-white cursor-pointer text-orange-400 focus:text-orange-300 focus:bg-stone-800">
                    <CreditCard size={16} />
                    <span className="font-bold text-sm">Plan & Suscripción</span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={handleLogout} className="flex items-center gap-3 px-4 py-3 rounded-xl text-rose-400 focus:bg-rose-950 focus:text-rose-300 cursor-pointer">
                  <LogOut size={16} />
                  <span className="font-bold text-sm">{t('dashboard.menu.logout')}</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-stone-800" />
                <DropdownMenuLabel className="text-[10px] font-black uppercase tracking-widest text-stone-500 px-4 py-2">
                  {t('dashboard.menu.language')}
                </DropdownMenuLabel>
                <div className="grid grid-cols-3 gap-1 px-2 pb-2">
                  {(['es', 'en', 'fr'] as const).map((lang) => (
                    <button
                      key={lang}
                      onClick={() => setLanguage(lang)}
                      className={`py-1.5 text-[10px] font-black rounded-xl transition-all ${
                        language === lang
                          ? 'bg-[#FF6B00] text-white shadow-md'
                          : 'text-stone-400 hover:bg-stone-800 hover:text-white'
                      }`}
                    >
                      {lang.toUpperCase()}
                    </button>
                  ))}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </aside>

      <GlobalSearch open={searchOpen} setOpen={setSearchOpen} />
    </>
  );
}
