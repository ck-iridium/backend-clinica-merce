'use client';

import React, { useState, useEffect, useCallback, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  LifeBuoy,
  Lightbulb,
  Wrench,
  MessageSquare,
  Send,
  Plus,
  RefreshCw,
  ImagePlus,
  X,
  Loader2,
  ArrowLeft,
  Clock,
  Sparkles,
  CheckCircle2,
  Search,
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
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { getSupportSessionContext } from '@/lib/support-auth';

interface TicketMessage {
  id: string;
  ticket_id: string;
  sender_type: 'tenant' | 'super_admin' | string;
  sender_name?: string | null;
  message: string;
  attachment_url?: string | null;
  created_at: string;
}

interface TenantTicket {
  id: string;
  tenant_id: string;
  user_id?: string | null;
  user_email?: string | null;
  user_name?: string | null;
  ticket_type: 'bug' | 'feature_request' | 'question' | string;
  title: string;
  description: string;
  priority: string;
  status: string;
  screen_context?: string | null;
  unread_for_tenant?: boolean;
  messages_count?: number;
  last_message_preview?: string | null;
  created_at: string;
  updated_at: string;
}

interface TenantTicketDetail extends TenantTicket {
  messages: TicketMessage[];
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  pending: { label: 'Pendiente', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_progress: { label: 'En Revisión', className: 'bg-sky-50 text-sky-800 border-sky-200' },
  planned: { label: 'En Roadmap', className: 'bg-violet-50 text-violet-800 border-violet-200' },
  resolved: { label: 'Resuelto', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  closed: { label: 'Cerrado', className: 'bg-stone-100 text-stone-600 border-stone-200' },
};

function SupportContent() {
  const searchParams = useSearchParams();
  const initialTicketId = searchParams.get('ticket');

  const [tickets, setTickets] = useState<TenantTicket[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [typeFilter, setTypeFilter] = useState<'all' | 'bug' | 'feature_request'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(initialTicketId);
  const [ticketDetail, setTicketDetail] = useState<TenantTicketDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replyAttachmentUrl, setReplyAttachmentUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  // Modal nueva consulta / sugerencia
  const [showNewModal, setShowNewModal] = useState(false);
  const [newType, setNewType] = useState<'bug' | 'feature_request'>('bug');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creatingTicket, setCreatingTicket] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

  const fetchTickets = useCallback(async () => {
    setLoadingList(true);
    try {
      const { tenantId, authToken } = await getSupportSessionContext();
      if (!tenantId || !authToken) {
        setLoadingList(false);
        return;
      }
      const res = await fetch(`${API_URL}/api/support/tickets`, {
        headers: {
          'X-Tenant-ID': tenantId,
          Authorization: `Bearer ${authToken}`,
        },
      });
      if (!res.ok) throw new Error('No se pudieron cargar tus tickets.');
      const data: TenantTicket[] = await res.json();
      setTickets(data);
      if (!selectedId && data.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 1024) {
        setSelectedId(data[0].id);
      }
    } catch (err: any) {
      toast.error(err.message || 'Error al cargar la Mesa de Ayuda.');
    } finally {
      setLoadingList(false);
    }
  }, [API_URL, selectedId]);

  const fetchTicketDetail = useCallback(
    async (ticketId: string) => {
      setLoadingDetail(true);
      try {
        const { tenantId, authToken } = await getSupportSessionContext();
        if (!tenantId || !authToken) return;
        const res = await fetch(`${API_URL}/api/support/tickets/${ticketId}`, {
          headers: {
            'X-Tenant-ID': tenantId,
            Authorization: `Bearer ${authToken}`,
          },
        });
        if (!res.ok) throw new Error('No se pudo abrir la conversación.');
        const detail: TenantTicketDetail = await res.json();
        setTicketDetail(detail);
        setTickets((prev) =>
          prev.map((t) => (t.id === detail.id ? { ...t, unread_for_tenant: false } : t))
        );
        window.dispatchEvent(new CustomEvent('support-tickets-updated'));
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
      } catch (err: any) {
        toast.error(err.message || 'No se pudo cargar el detalle.');
      } finally {
        setLoadingDetail(false);
      }
    },
    [API_URL]
  );

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  useEffect(() => {
    if (selectedId) {
      fetchTicketDetail(selectedId);
    } else {
      setTicketDetail(null);
    }
  }, [selectedId, fetchTicketDetail]);

  const uploadImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast.error('Solo puedes adjuntar imágenes o capturas de pantalla.');
      return;
    }
    setUploadingImage(true);
    try {
      const { tenantId, authToken } = await getSupportSessionContext();
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_URL}/upload/`, {
        method: 'POST',
        headers: {
          ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}),
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: formData,
      });
      if (!res.ok) throw new Error('Error al subir la captura.');
      const data = await res.json();
      setReplyAttachmentUrl(data.url);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo adjuntar la imagen.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadImageFile(file);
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
          await uploadImageFile(file);
          return;
        }
      }
    }
  };

  const handleSendReply = async () => {
    if (!ticketDetail) return;
    if (!replyText.trim() && !replyAttachmentUrl) return;
    setSendingReply(true);
    try {
      const { tenantId, authToken } = await getSupportSessionContext();
      const res = await fetch(`${API_URL}/api/support/tickets/${ticketDetail.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          message: replyText.trim(),
          attachment_url: replyAttachmentUrl,
        }),
      });
      if (!res.ok) throw new Error('No se pudo enviar tu mensaje.');
      const newMsg: TicketMessage = await res.json();

      setTicketDetail((prev) =>
        prev
          ? {
              ...prev,
              status: prev.status === 'resolved' || prev.status === 'closed' ? 'in_progress' : prev.status,
              messages: [...prev.messages, newMsg],
            }
          : prev
      );
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketDetail.id
            ? {
                ...t,
                status: t.status === 'resolved' || t.status === 'closed' ? 'in_progress' : t.status,
                messages_count: (t.messages_count || 0) + 1,
                last_message_preview: `Tú: ${newMsg.message.slice(0, 80)}`,
              }
            : t
        )
      );
      setReplyText('');
      setReplyAttachmentUrl(null);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: any) {
      toast.error(err.message || 'Error al enviar la respuesta.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDescription.trim()) {
      toast.error('Por favor, completa el asunto y la descripción.');
      return;
    }
    setCreatingTicket(true);
    try {
      const { tenantId, authToken, userEmail, userName } = await getSupportSessionContext();
      const res = await fetch(`${API_URL}/api/support/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          ticket_type: newType,
          title: newTitle.trim(),
          description: newDescription.trim(),
          priority: newType === 'feature_request' ? 'medium' : 'high',
          screen_context: '/dashboard/support',
          user_email: userEmail || null,
          user_name: userName || null,
        }),
      });
      if (!res.ok) throw new Error('No se pudo registrar la solicitud.');
      const created: TenantTicket = await res.json();
      setTickets((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setShowNewModal(false);
      setNewTitle('');
      setNewDescription('');
      toast.success(
        newType === 'feature_request'
          ? 'Sugerencia registrada para el equipo.'
          : 'Ticket enviado a soporte técnico.'
      );
      window.dispatchEvent(new CustomEvent('support-tickets-updated'));
    } catch (err: any) {
      toast.error(err.message || 'Error al crear la solicitud.');
    } finally {
      setCreatingTicket(false);
    }
  };

  const filteredTickets = tickets.filter((t) => {
    if (typeFilter !== 'all' && t.ticket_type !== typeFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      if (!t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6 pb-20">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#D4AF37]">
            ProBookia Care
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-stone-900 mt-1">
            Mesa de Ayuda & Sugerencias
          </h1>
          <p className="text-sm text-stone-500 mt-1">
            Sigue el estado de tus incidencias técnicas, revisa tus sugerencias en el roadmap y conversa con nuestro equipo.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchTickets();
              if (selectedId) fetchTicketDetail(selectedId);
            }}
            className="rounded-xl gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Actualizar
          </Button>
          <Button
            variant="luxury"
            size="sm"
            onClick={() => setShowNewModal(true)}
            className="rounded-xl gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nueva Consulta / Sugerencia
          </Button>
        </div>
      </div>

      {/* Layout Maestro-Detalle */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Lista de Tickets */}
        <Card
          className={`lg:col-span-5 p-4 rounded-2xl border-stone-200/70 bg-white/90 shadow-sm space-y-4 ${
            selectedId ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: 'Todas', icon: LifeBuoy },
              { id: 'bug', label: 'Incidencias', icon: Wrench },
              { id: 'feature_request', label: 'Sugerencias', icon: Lightbulb },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = typeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setTypeFilter(tab.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                    active
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'bg-stone-100/80 text-stone-600 hover:bg-stone-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por asunto o detalle..."
              className="pl-8 h-9 text-xs rounded-xl"
            />
          </div>

          {loadingList ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredTickets.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <LifeBuoy className="w-9 h-9 text-stone-300 mx-auto" />
              <p className="font-serif text-base text-stone-700">Sin consultas registradas</p>
              <p className="text-xs text-stone-400 max-w-xs mx-auto">
                Puedes crear una nueva consulta arriba o pedirle al Co-Piloto AI que abra un ticket o sugerencia por ti.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[62vh] overflow-y-auto pr-1">
              {filteredTickets.map((tk) => {
                const isSelected = tk.id === selectedId;
                const isFeature = tk.ticket_type === 'feature_request';
                const st = STATUS_BADGES[tk.status] || STATUS_BADGES.pending;

                return (
                  <button
                    key={tk.id}
                    type="button"
                    onClick={() => setSelectedId(tk.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all space-y-2 ${
                      isSelected
                        ? 'bg-[#FAF9F6] border-[#D4AF37] ring-1 ring-[#D4AF37]/25'
                        : tk.unread_for_tenant
                        ? 'bg-amber-50/40 border-[#FF6B00]/40 hover:border-[#FF6B00]'
                        : 'bg-white border-stone-200/70 hover:border-stone-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            isFeature
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-800 border-rose-200'
                          }`}
                        >
                          {isFeature ? <Lightbulb className="w-2.5 h-2.5" /> : <Wrench className="w-2.5 h-2.5" />}
                          {isFeature ? 'Sugerencia' : 'Incidencia'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${st.className}`}>
                          {st.label}
                        </span>
                      </div>
                      {tk.unread_for_tenant && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FF6B00] text-white text-[9px] font-bold uppercase">
                          Nueva resp.
                        </span>
                      )}
                    </div>

                    <p className="font-serif font-semibold text-sm text-stone-900 line-clamp-1">
                      {tk.title}
                    </p>

                    <p className="text-xs text-stone-500 line-clamp-2">
                      {tk.last_message_preview || tk.description}
                    </p>

                    <div className="flex items-center justify-between text-[10.5px] text-stone-400 pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(tk.updated_at).toLocaleDateString('es-ES')}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        {tk.messages_count || 0} mensajes
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {/* Detalle y Conversación */}
        <Card
          className={`lg:col-span-7 rounded-2xl border-stone-200/70 bg-white/95 shadow-sm flex flex-col min-h-[540px] max-h-[75vh] overflow-hidden ${
            selectedId ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedId ? (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF9F6] border border-stone-200/70 flex items-center justify-center text-[#D4AF37]">
                <Sparkles className="w-6 h-6" />
              </div>
              <p className="font-serif text-lg text-stone-800">Selecciona una consulta</p>
              <p className="text-xs text-stone-400 max-w-sm">
                Haz clic en cualquiera de tus tickets o sugerencias para ver el estado actualizado y conversar con el equipo de ProBookia.
              </p>
            </div>
          ) : loadingDetail || !ticketDetail ? (
            <div className="p-6 space-y-4">
              <Skeleton className="h-7 w-2/3 rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-44 w-full rounded-xl" />
            </div>
          ) : (
            <>
              {/* Cabecera del Ticket seleccionado */}
              <div className="p-5 border-b border-stone-200/70 bg-[#FAF9F6]/70 space-y-2 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="lg:hidden inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    Volver a la lista
                  </button>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                        (STATUS_BADGES[ticketDetail.status] || STATUS_BADGES.pending).className
                      }`}
                    >
                      {(STATUS_BADGES[ticketDetail.status] || STATUS_BADGES.pending).label}
                    </span>
                    <span className="text-[11px] text-stone-400">
                      {new Date(ticketDetail.created_at).toLocaleString('es-ES')}
                    </span>
                  </div>
                </div>

                <h2 className="font-serif text-lg font-bold text-stone-900">{ticketDetail.title}</h2>
                <p className="text-xs text-stone-600 whitespace-pre-wrap leading-relaxed bg-white p-3 rounded-xl border border-stone-200/60">
                  {ticketDetail.description}
                </p>
              </div>

              {/* Hilo de mensajes */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#FAF9F6]/40">
                {ticketDetail.messages.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5 text-stone-400">
                    <CheckCircle2 className="w-7 h-7 mx-auto text-stone-300" />
                    <p className="text-xs font-medium text-stone-600">
                      Tu solicitud ha sido recibida correctamente.
                    </p>
                    <p className="text-[11px]">
                      Si deseas añadir más detalles o una captura de pantalla, puedes escribir abajo.
                    </p>
                  </div>
                ) : (
                  ticketDetail.messages.map((m) => {
                    const isMe = m.sender_type === 'tenant';
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col max-w-[85%] rounded-2xl px-4 py-3 text-xs shadow-xs ${
                          isMe
                            ? 'ml-auto bg-stone-900 text-white rounded-br-sm'
                            : 'mr-auto bg-white border border-stone-200/80 text-stone-800 rounded-bl-sm'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 mb-1 opacity-75 text-[10px]">
                          <span className="font-semibold">
                            {isMe ? m.sender_name || 'Tú' : 'Equipo ProBookia'}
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
                              alt="Captura adjunta"
                              className="max-h-44 rounded-lg border border-stone-200/40 object-cover"
                            />
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Caja de respuesta */}
              <div className="p-4 border-t border-stone-200/70 bg-white space-y-2.5 shrink-0">
                {replyAttachmentUrl && (
                  <div className="flex items-center gap-2 p-2 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                    <img
                      src={replyAttachmentUrl}
                      alt="Preview"
                      className="w-10 h-10 rounded-lg object-cover"
                    />
                    <span className="text-stone-600 truncate flex-1">Captura lista para enviar</span>
                    <button
                      type="button"
                      onClick={() => setReplyAttachmentUrl(null)}
                      className="p-1 text-stone-400 hover:text-stone-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadImage}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingImage || sendingReply}
                    className="h-10 w-10 rounded-xl shrink-0"
                    title="Adjuntar captura de pantalla"
                  >
                    {uploadingImage ? (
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
                    {sendingReply ? 'Enviando...' : 'Enviar'}
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>

      {/* Modal para crear ticket o sugerencia manualmente */}
      <Dialog open={showNewModal} onOpenChange={setShowNewModal}>
        <DialogContent className="rounded-2xl max-w-lg p-6 sm:p-7">
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Nueva Consulta o Sugerencia</DialogTitle>
            <DialogDescription className="text-xs text-stone-500">
              Cuéntanos si has encontrado un problema técnico o si echas en falta alguna función nueva.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateTicket} className="space-y-4 py-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setNewType('bug')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-medium transition-all ${
                  newType === 'bug'
                    ? 'bg-rose-50 border-rose-300 text-rose-900'
                    : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                Incidencia Técnica
              </button>
              <button
                type="button"
                onClick={() => setNewType('feature_request')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-medium transition-all ${
                  newType === 'feature_request'
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                }`}
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Sugerir Mejora
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-stone-700">Asunto</label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={
                  newType === 'feature_request'
                    ? 'Ej: Añadir galería de equipo en la portada'
                    : 'Ej: Error al editar precio de un tratamiento'
                }
                maxLength={180}
                className="rounded-xl text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-stone-700">Descripción</label>
              <Textarea
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                rows={4}
                placeholder="Explícanos brevemente qué ocurre o cómo te gustaría que funcionara..."
                className="rounded-xl text-sm"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowNewModal(false)}
                className="rounded-xl"
              >
                Cancelar
              </Button>
              <Button type="submit" variant="luxury" disabled={creatingTicket} className="rounded-xl">
                {creatingTicket ? 'Enviando...' : 'Enviar al Equipo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function TenantSupportPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-12 w-64 rounded-xl" />
          <Skeleton className="h-[520px] w-full rounded-2xl" />
        </div>
      }
    >
      <SupportContent />
    </Suspense>
  );
}
