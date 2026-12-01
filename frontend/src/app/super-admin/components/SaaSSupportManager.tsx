'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  LifeBuoy,
  Lightbulb,
  Wrench,
  Eye,
  MessageSquare,
  RefreshCw,
  Search,
  CheckCircle2,
  Clock,
  Sparkles,
  Mail,
  ExternalLink,
  Send,
  Lock,
  ImagePlus,
  X,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { startTenantImpersonation } from '../utils/impersonate';

interface TicketMessageItem {
  id: string;
  ticket_id: string;
  sender_type: 'tenant' | 'super_admin' | string;
  sender_name?: string | null;
  message: string;
  attachment_url?: string | null;
  created_at: string;
}

interface SupportTicketItem {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  tenant_plan: string;
  user_id?: string | null;
  user_email?: string | null;
  user_name?: string | null;
  ticket_type: 'bug' | 'feature_request' | 'question' | string;
  title: string;
  description: string;
  priority: string;
  status: string;
  screen_context?: string | null;
  chat_context?: string | null;
  admin_notes?: string | null;
  unread_for_admin?: boolean;
  messages_count?: number;
  last_message_preview?: string | null;
  created_at: string;
  updated_at: string;
}

interface SaaSSupportManagerProps {
  accessToken: string;
}

const STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  pending: { label: 'Pendiente', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_progress: { label: 'En Revisión', badgeClass: 'bg-sky-50 text-sky-800 border-sky-200' },
  planned: { label: 'En Roadmap', badgeClass: 'bg-violet-50 text-violet-800 border-violet-200' },
  resolved: { label: 'Resuelto', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  closed: { label: 'Cerrado', badgeClass: 'bg-stone-100 text-stone-600 border-stone-200' },
};

export default function SaaSSupportManager({ accessToken }: SaaSSupportManagerProps) {
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'bug' | 'feature_request'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [impersonatingId, setImpersonatingId] = useState<string | null>(null);
  const [expandedChatId, setExpandedChatId] = useState<string | null>(null);

  // Modal de gestión y conversación
  const [editingTicket, setEditingTicket] = useState<SupportTicketItem | null>(null);
  const [editStatus, setEditStatus] = useState('pending');
  const [editNotes, setEditNotes] = useState('');
  const [notifyTenant, setNotifyTenant] = useState(true);
  const [savingMeta, setSavingMeta] = useState(false);

  const [threadMessages, setThreadMessages] = useState<TicketMessageItem[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyAttachmentUrl, setReplyAttachmentUrl] = useState<string | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  const fetchTickets = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/super-admin/tickets`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Error al cargar la mesa de ayuda.');
      const data = await res.json();
      setTickets(data);
    } catch (err: any) {
      toast.error(err.message || 'No se pudieron cargar los tickets.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, API_URL]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleImpersonateFromTicket = async (ticket: SupportTicketItem) => {
    setImpersonatingId(ticket.id);
    try {
      const targetPath =
        ticket.screen_context && ticket.screen_context.startsWith('/dashboard')
          ? ticket.screen_context
          : '/dashboard';
      toast.success(`Iniciando Modo Soporte: ${ticket.tenant_name}...`);
      await startTenantImpersonation(ticket.tenant_id, accessToken, targetPath);
    } catch (err: any) {
      toast.error(err.message || 'Error al impersonar clínica.');
    } finally {
      setImpersonatingId(null);
    }
  };

  const openManageModal = async (ticket: SupportTicketItem) => {
    setEditingTicket(ticket);
    setEditStatus(ticket.status);
    setEditNotes(ticket.admin_notes || '');
    setNotifyTenant(Boolean(ticket.user_email));
    setReplyText('');
    setReplyAttachmentUrl(null);
    setLoadingThread(true);
    setThreadMessages([]);

    try {
      const res = await fetch(`${API_URL}/super-admin/tickets/${ticket.id}/messages`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const msgs = await res.json();
        setThreadMessages(msgs);
        setTickets((prev) =>
          prev.map((t) => (t.id === ticket.id ? { ...t, unread_for_admin: false } : t))
        );
        setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
      }
    } catch {
      toast.error('No se pudo cargar el hilo de mensajes.');
    } finally {
      setLoadingThread(false);
    }
  };

  const handleSaveTicketMeta = async () => {
    if (!editingTicket) return;
    setSavingMeta(true);
    try {
      const res = await fetch(`${API_URL}/super-admin/tickets/${editingTicket.id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: editStatus,
          admin_notes: editNotes,
          notify_tenant: notifyTenant,
        }),
      });
      if (!res.ok) throw new Error('No se pudo actualizar el ticket.');
      const updated = await res.json();
      setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setEditingTicket(updated);
      toast.success('Estado y notas privadas guardados.');
    } catch (err: any) {
      toast.error(err.message || 'Error al guardar cambios.');
    } finally {
      setSavingMeta(false);
    }
  };

  const uploadAttachmentFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Solo se permiten capturas de imagen.');
      return;
    }
    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_URL}/upload/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          ...(editingTicket?.tenant_id ? { 'X-Tenant-ID': editingTicket.tenant_id } : {}),
        },
        body: formData,
      });
      if (!res.ok) throw new Error('Error al subir imagen.');
      const data = await res.json();
      setReplyAttachmentUrl(data.url);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo adjuntar la captura.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadAttachmentFile(file);
    if (e.target) e.target.value = '';
  };

  const handlePasteReply = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          const ext = items[i].type.split('/')[1] || 'png';
          const file = new File([blob], `captura_${Date.now()}.${ext}`, { type: items[i].type });
          await uploadAttachmentFile(file);
          return;
        }
      }
    }
  };

  const handleSendReply = async () => {
    if (!editingTicket) return;
    if (!replyText.trim() && !replyAttachmentUrl) return;
    setSendingReply(true);
    try {
      const res = await fetch(`${API_URL}/super-admin/tickets/${editingTicket.id}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: replyText.trim(),
          attachment_url: replyAttachmentUrl,
          status: editStatus,
          notify_tenant: notifyTenant,
        }),
      });
      if (!res.ok) throw new Error('No se pudo enviar la respuesta.');
      const newMsg: TicketMessageItem = await res.json();
      setThreadMessages((prev) => [...prev, newMsg]);
      setReplyText('');
      setReplyAttachmentUrl(null);

      const newStatus = editStatus === 'pending' ? 'in_progress' : editStatus;
      setEditStatus(newStatus);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === editingTicket.id
            ? {
                ...t,
                status: newStatus,
                unread_for_admin: false,
                messages_count: (t.messages_count || 0) + 1,
                last_message_preview: `Tú: ${newMsg.message.slice(0, 80)}`,
              }
            : t
        )
      );
      toast.success(
        notifyTenant && editingTicket.user_email
          ? 'Respuesta enviada al cliente (con aviso por email).'
          : 'Respuesta enviada al hilo.'
      );
      setTimeout(() => threadEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: any) {
      toast.error(err.message || 'Error al responder.');
    } finally {
      setSendingReply(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (typeFilter !== 'all' && t.ticket_type !== typeFilter) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tenant_name.toLowerCase().includes(q) ||
        t.tenant_slug.toLowerCase().includes(q);
      if (!match) return false;
    }
    return true;
  });

  const openBugsCount = tickets.filter(
    (t) => t.ticket_type !== 'feature_request' && !['resolved', 'closed'].includes(t.status)
  ).length;
  const featureRequestsCount = tickets.filter(
    (t) => t.ticket_type === 'feature_request' && !['resolved', 'closed'].includes(t.status)
  ).length;
  const vipOpenCount = tickets.filter(
    (t) => t.tenant_plan.toLowerCase() === 'gold' && !['resolved', 'closed'].includes(t.status)
  ).length;
  const resolvedCount = tickets.filter((t) => ['resolved', 'closed'].includes(t.status)).length;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6] p-6 md:p-8 space-y-6">
      {/* KPIs de Mesa de Ayuda */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-5 rounded-2xl border-stone-200/70 bg-white/90 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Incidencias Abiertas
            </p>
            <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{openBugsCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Wrench className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-5 rounded-2xl border-stone-200/70 bg-white/90 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Sugerencias (Roadmap)
            </p>
            <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{featureRequestsCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#FF6B00] flex items-center justify-center">
            <Lightbulb className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-5 rounded-2xl border-[#D4AF37]/30 bg-white/90 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#b08e23]">
              VIP Élite Pendientes
            </p>
            <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{vipOpenCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#fcf8e5] text-[#D4AF37] flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-5 rounded-2xl border-stone-200/70 bg-white/90 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Resueltos / Implementados
            </p>
            <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{resolvedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </Card>
      </div>

      {/* Filtros y Búsqueda */}
      <Card className="p-4 rounded-2xl border-stone-200/70 bg-white/90 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'Todos', icon: LifeBuoy },
            { id: 'bug', label: 'Incidencias Técnicas', icon: Wrench },
            { id: 'feature_request', label: 'Sugerencias (Roadmap)', icon: Lightbulb },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = typeFilter === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setTypeFilter(tab.id as any)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                  active
                    ? 'bg-stone-900 text-white shadow-xs'
                    : 'bg-stone-100/70 text-stone-600 hover:bg-stone-200/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs text-stone-700 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
          >
            <option value="all">Todos los estados</option>
            <option value="pending">Pendientes</option>
            <option value="in_progress">En Revisión</option>
            <option value="planned">En Roadmap</option>
            <option value="resolved">Resueltos</option>
            <option value="closed">Cerrados</option>
          </select>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar clínica o asunto..."
              className="pl-8 h-9 text-xs rounded-xl"
            />
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchTickets}
            className="h-9 rounded-xl gap-1.5 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar
          </Button>
        </div>
      </Card>

      {/* Listado */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-2xl" />
          ))}
        </div>
      ) : filteredTickets.length === 0 ? (
        <Card className="p-12 rounded-2xl border-stone-200/70 bg-white/80 text-center space-y-2">
          <LifeBuoy className="w-10 h-10 text-stone-300 mx-auto" />
          <p className="font-serif text-lg text-stone-700">Sin tickets ni sugerencias en esta vista</p>
          <p className="text-xs text-stone-400">
            Cuando tus clientes reporten un problema o pidan una nueva función desde su Co-Piloto, aparecerán aquí.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredTickets.map((ticket) => {
            const isFeature = ticket.ticket_type === 'feature_request';
            const isGold = ticket.tenant_plan.toLowerCase() === 'gold';
            const st = STATUS_LABELS[ticket.status] || STATUS_LABELS.pending;
            const isExpanded = expandedChatId === ticket.id;

            return (
              <Card
                key={ticket.id}
                className={`p-5 rounded-2xl border bg-white/95 shadow-sm transition-all ${
                  ticket.unread_for_admin
                    ? 'border-[#FF6B00]/50 ring-1 ring-[#FF6B00]/15'
                    : isGold && ticket.status === 'pending'
                    ? 'border-[#D4AF37]/50 ring-1 ring-[#D4AF37]/15'
                    : 'border-stone-200/70'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2.5 flex-1 min-w-0">
                    {/* Badges de cabecera */}
                    <div className="flex flex-wrap items-center gap-2">
                      {ticket.unread_for_admin && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#FF6B00] text-white">
                          Sin leer
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide border ${
                          isFeature
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {isFeature ? <Lightbulb className="w-3 h-3" /> : <Wrench className="w-3 h-3" />}
                        {isFeature ? 'Sugerencia' : 'Incidencia'}
                      </span>

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isGold
                            ? 'bg-stone-900 text-[#D4AF37] border border-[#D4AF37]/40'
                            : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {ticket.tenant_name} · {ticket.tenant_plan.toUpperCase()}
                      </span>

                      {ticket.screen_context && (
                        <span className="text-[11px] font-mono text-stone-400 bg-stone-50 px-2 py-0.5 rounded-md border border-stone-200/60">
                          {ticket.screen_context}
                        </span>
                      )}
                    </div>

                    {/* Título y descripción */}
                    <div>
                      <h3 className="text-base font-serif font-bold text-stone-900">{ticket.title}</h3>
                      <p className="text-sm text-stone-600 mt-1 whitespace-pre-wrap leading-relaxed">
                        {ticket.description}
                      </p>
                    </div>

                    {/* Último mensaje del hilo */}
                    {ticket.last_message_preview && (
                      <div className="text-xs bg-stone-50 border border-stone-200/70 px-3 py-2 rounded-xl text-stone-700 flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#1d2b58] shrink-0" />
                        <span className="truncate">{ticket.last_message_preview}</span>
                      </div>
                    )}

                    {/* Notas internas privadas */}
                    {ticket.admin_notes && (
                      <div className="text-xs bg-[#FAF9F6] border-l-2 border-[#D4AF37] px-3 py-2 rounded-r-xl text-stone-700 flex items-center gap-1.5">
                        <Lock className="w-3 h-3 text-[#b08e23] shrink-0" />
                        <span>
                          <span className="font-semibold text-stone-900">Nota privada: </span>
                          {ticket.admin_notes}
                        </span>
                      </div>
                    )}

                    {/* Meta usuario y fecha */}
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-stone-400 pt-1">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(ticket.created_at).toLocaleString('es-ES')}
                      </span>
                      {(ticket.user_name || ticket.user_email) && (
                        <span className="inline-flex items-center gap-1">
                          <Mail className="w-3 h-3" />
                          {ticket.user_name ? `${ticket.user_name} ` : ''}
                          {ticket.user_email ? `(${ticket.user_email})` : ''}
                        </span>
                      )}
                      {ticket.chat_context && (
                        <button
                          type="button"
                          onClick={() => setExpandedChatId(isExpanded ? null : ticket.id)}
                          className="inline-flex items-center gap-1 text-[#1d2b58] hover:underline font-medium"
                        >
                          <MessageSquare className="w-3 h-3" />
                          {isExpanded ? 'Ocultar hilo con Copiloto' : 'Ver hilo con Copiloto'}
                        </button>
                      )}
                    </div>

                    {isExpanded && ticket.chat_context && (
                      <pre className="mt-2 p-3 rounded-xl bg-stone-900 text-stone-200 text-[11px] font-mono whitespace-pre-wrap overflow-x-auto max-h-48">
                        {ticket.chat_context}
                      </pre>
                    )}
                  </div>

                  {/* Botones de Acción */}
                  <div className="flex sm:flex-row lg:flex-col gap-2 shrink-0">
                    <Button
                      variant="luxury"
                      size="sm"
                      onClick={() => handleImpersonateFromTicket(ticket)}
                      disabled={impersonatingId === ticket.id}
                      className="rounded-xl gap-1.5 text-xs justify-center"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {impersonatingId === ticket.id ? 'Entrando...' : 'Entrar en Modo Soporte'}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openManageModal(ticket)}
                      className="rounded-xl gap-1.5 text-xs justify-center"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Conversación ({ticket.messages_count || 0})
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal de Conversación y Gestión de Ticket */}
      <Dialog open={!!editingTicket} onOpenChange={(open) => !open && setEditingTicket(null)}>
        <DialogContent className="rounded-2xl max-w-3xl max-h-[90vh] flex flex-col overflow-hidden p-6 sm:p-7">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl pr-6">
              {editingTicket?.title}
            </DialogTitle>
            {editingTicket && (
              <p className="text-xs text-stone-500">
                {editingTicket.tenant_name} · {editingTicket.user_email || 'Sin email'} ·{' '}
                <span className="font-mono">{editingTicket.screen_context || '/dashboard'}</span>
              </p>
            )}
          </DialogHeader>

          {editingTicket && (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 flex-1 min-h-0 overflow-y-auto py-2">
              {/* Columna Izquierda: Estado y Nota Privada */}
              <div className="lg:col-span-2 space-y-4 border-b lg:border-b-0 lg:border-r border-stone-200/70 pb-4 lg:pb-0 lg:pr-4">
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Descripción original
                  </p>
                  <p className="text-xs text-stone-700 whitespace-pre-wrap leading-relaxed">
                    {editingTicket.description}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-stone-700">Estado del ticket</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                    className="w-full h-9 rounded-xl border border-stone-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
                  >
                    <option value="pending">Pendiente</option>
                    <option value="in_progress">En Revisión</option>
                    <option value="planned">Planificada en Roadmap</option>
                    <option value="resolved">Resuelta / Implementada</option>
                    <option value="closed">Cerrada</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-stone-700 flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-[#b08e23]" />
                    Nota interna (solo tú la ves)
                  </label>
                  <Textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    rows={3}
                    placeholder="Apuntes técnicos privados sobre esta clínica..."
                    className="rounded-xl text-xs"
                  />
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSaveTicketMeta}
                  disabled={savingMeta}
                  className="w-full rounded-xl text-xs"
                >
                  {savingMeta ? 'Guardando...' : 'Guardar Estado / Nota Privada'}
                </Button>
              </div>

              {/* Columna Derecha: Hilo de Conversación Público */}
              <div className="lg:col-span-3 flex flex-col min-h-[320px] max-h-[55vh]">
                <div className="text-xs font-semibold text-stone-700 mb-2 flex items-center justify-between">
                  <span>Hilo de conversación con el cliente</span>
                  {editingTicket.user_email && (
                    <label className="flex items-center gap-1.5 text-[11px] font-normal text-stone-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notifyTenant}
                        onChange={(e) => setNotifyTenant(e.target.checked)}
                        className="rounded border-stone-300 text-[#D4AF37] focus:ring-[#D4AF37]"
                      />
                      Avisar por email
                    </label>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto rounded-xl border border-stone-200/70 bg-[#FAF9F6] p-3 space-y-3">
                  {loadingThread ? (
                    <div className="space-y-2">
                      <Skeleton className="h-12 w-3/4 rounded-xl" />
                      <Skeleton className="h-12 w-2/3 ml-auto rounded-xl" />
                    </div>
                  ) : threadMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-8 text-stone-400">
                      <MessageSquare className="w-7 h-7 mb-2 text-stone-300" />
                      <p className="text-xs">Aún no hay mensajes en el hilo.</p>
                      <p className="text-[11px]">Escribe abajo para iniciar la conversación con el cliente.</p>
                    </div>
                  ) : (
                    threadMessages.map((m) => {
                      const isAdmin = m.sender_type === 'super_admin';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs shadow-xs ${
                            isAdmin
                              ? 'ml-auto bg-stone-900 text-white rounded-br-sm'
                              : 'mr-auto bg-white border border-stone-200/80 text-stone-800 rounded-bl-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1 opacity-75 text-[10px]">
                            <span className="font-semibold">
                              {isAdmin ? 'Tú (Soporte ProBookia)' : m.sender_name || 'Cliente'}
                            </span>
                            <span>{new Date(m.created_at).toLocaleString('es-ES')}</span>
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>
                          {m.attachment_url && (
                            <a
                              href={m.attachment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 block"
                            >
                              <img
                                src={m.attachment_url}
                                alt="Adjunto"
                                className="max-h-40 rounded-lg border border-white/20 object-cover"
                              />
                            </a>
                          )}
                        </div>
                      );
                    })
                  )}
                  <div ref={threadEndRef} />
                </div>

                {/* Caja de respuesta */}
                <div className="mt-3 space-y-2">
                  {replyAttachmentUrl && (
                    <div className="flex items-center gap-2 p-2 rounded-xl bg-stone-100 border border-stone-200 text-xs">
                      <img
                        src={replyAttachmentUrl}
                        alt="Preview"
                        className="w-9 h-9 rounded-lg object-cover"
                      />
                      <span className="text-stone-600 truncate flex-1">Captura adjunta</span>
                      <button
                        type="button"
                        onClick={() => setReplyAttachmentUrl(null)}
                        className="p-1 text-stone-400 hover:text-stone-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="flex items-end gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleUploadAttachment}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploadingAttachment || sendingReply}
                      className="h-10 w-10 rounded-xl shrink-0"
                      title="Adjuntar captura"
                    >
                      {uploadingAttachment ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ImagePlus className="w-4 h-4" />
                      )}
                    </Button>

                    <Textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onPaste={handlePasteReply}
                      rows={2}
                      placeholder="Escribe una respuesta o pega una captura (Ctrl+V)..."
                      className="rounded-xl text-xs resize-none flex-1"
                    />

                    <Button
                      type="button"
                      variant="luxury"
                      onClick={handleSendReply}
                      disabled={sendingReply || (!replyText.trim() && !replyAttachmentUrl)}
                      className="h-10 rounded-xl gap-1.5 text-xs shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingReply ? 'Enviando...' : 'Responder'}
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
