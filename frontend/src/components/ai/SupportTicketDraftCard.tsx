'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Lightbulb, Wrench, CheckCircle2, Pencil, X, Send, Loader2, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getSupportSessionContext } from '@/lib/support-auth';

export interface TicketDraftPayload {
  ticket_type: 'bug' | 'feature_request' | 'question' | string;
  title: string;
  description: string;
  priority?: string;
}

interface SupportTicketDraftCardProps {
  draft: TicketDraftPayload;
  language: string;
  userName?: string | null;
  chatContext?: string;
}

export default function SupportTicketDraftCard({
  draft,
  language,
  userName,
  chatContext,
}: SupportTicketDraftCardProps) {
  const [status, setStatus] = useState<'draft' | 'sending' | 'sent' | 'cancelled'>('draft');
  const [isEditing, setIsEditing] = useState(false);
  const [ticketType, setTicketType] = useState(draft.ticket_type || 'bug');
  const [title, setTitle] = useState(draft.title || '');
  const [description, setDescription] = useState(draft.description || '');

  const isFeature = ticketType === 'feature_request';

  const handleConfirmSend = async () => {
    if (!title.trim() || !description.trim()) {
      toast.error(
        language === 'fr'
          ? 'Veuillez renseigner un titre et une description.'
          : language === 'en'
          ? 'Please enter a title and description.'
          : 'Por favor, completa el título y la descripción.'
      );
      return;
    }

    const { tenantId, authToken, userEmail } = await getSupportSessionContext();

    if (!tenantId) {
      toast.error('No se pudo identificar tu centro (tenant_id).');
      return;
    }

    setStatus('sending');
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
      const screenContext = typeof window !== 'undefined' ? window.location.pathname : '/dashboard';

      const res = await fetch(`${API_URL}/api/support/tickets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tenant-ID': tenantId,
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({
          ticket_type: ticketType,
          title: title.trim(),
          description: description.trim(),
          priority: draft.priority || (isFeature ? 'medium' : 'high'),
          screen_context: screenContext,
          chat_context: chatContext || null,
          user_email: userEmail || null,
          user_name: userName || null,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || 'Error al enviar el ticket');
      }

      setStatus('sent');
      setIsEditing(false);
      toast.success(
        isFeature
          ? language === 'fr'
            ? 'Suggestion envoyée à l\'équipe produit !'
            : language === 'en'
            ? 'Suggestion sent to the product team!'
            : '¡Sugerencia enviada al equipo de ProBookia!'
          : language === 'fr'
          ? 'Ticket envoyé au support technique !'
          : language === 'en'
          ? 'Support ticket submitted!'
          : '¡Ticket enviado a soporte técnico!'
      );
    } catch (err: any) {
      setStatus('draft');
      toast.error(err.message || 'No se pudo enviar la solicitud.');
    }
  };

  if (status === 'cancelled') {
    return (
      <div className="mt-2 px-3 py-2 rounded-xl border border-stone-200/80 bg-stone-50 text-[11px] text-stone-400 italic">
        {language === 'fr'
          ? 'Brouillon annulé.'
          : language === 'en'
          ? 'Draft discarded.'
          : 'Borrador descartado.'}
      </div>
    );
  }

  if (status === 'sent') {
    return (
      <div className="mt-2 p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 text-emerald-950 shadow-xs space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
          <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
          <span>
            {isFeature
              ? language === 'fr'
                ? 'Suggestion enregistrée dans notre roadmap'
                : language === 'en'
                ? 'Suggestion logged for our roadmap'
                : 'Sugerencia registrada para el equipo'
              : language === 'fr'
              ? 'Ticket envoyé au support'
              : language === 'en'
              ? 'Ticket sent to support'
              : 'Ticket enviado a soporte técnico'}
          </span>
        </div>
        <p className="text-[11.5px] font-medium text-emerald-900/90">{title}</p>
        <p className="text-[10.5px] text-emerald-700/80">
          {language === 'fr'
            ? 'Vous recevrez les mises à jour par e-mail et dans votre espace support.'
            : language === 'en'
            ? 'We will update you by email and in your support panel.'
            : 'Te avisaremos por email y podrás seguir el hilo en tu Mesa de Ayuda.'}
        </p>
        <Link
          href="/dashboard/support"
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 pt-0.5"
        >
          {language === 'fr'
            ? 'Voir mes demandes'
            : language === 'en'
            ? 'View my tickets'
            : 'Ver mis consultas y sugerencias'}
          <ArrowUpRight size={12} />
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-2 p-3.5 rounded-2xl border border-stone-200/90 bg-white shadow-sm space-y-3">
      {/* Cabecera de la Tarjeta */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase ${
            isFeature
              ? 'bg-amber-50 text-amber-800 border border-amber-200/70'
              : 'bg-rose-50 text-rose-800 border border-rose-200/70'
          }`}
        >
          {isFeature ? <Lightbulb size={11} className="text-[#FF6B00]" /> : <Wrench size={11} />}
          {isFeature
            ? language === 'fr'
              ? 'Suggestion'
              : language === 'en'
              ? 'Feature Request'
              : 'Sugerencia de mejora'
            : language === 'fr'
            ? 'Ticket Support'
            : language === 'en'
            ? 'Support Ticket'
            : 'Incidencia técnica'}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            className="p-1 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
            title={language === 'en' ? 'Edit' : 'Editar'}
          >
            <Pencil size={12} />
          </button>
          <button
            type="button"
            onClick={() => setStatus('cancelled')}
            className="p-1 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            title={language === 'en' ? 'Discard' : 'Descartar'}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Contenido editable o vista limpia */}
      {isEditing ? (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTicketType('bug')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-medium border transition-colors ${
                ticketType === 'bug'
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50 text-stone-600 border-stone-200'
              }`}
            >
              Incidencia
            </button>
            <button
              type="button"
              onClick={() => setTicketType('feature_request')}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-medium border transition-colors ${
                ticketType === 'feature_request'
                  ? 'bg-stone-900 text-white border-stone-900'
                  : 'bg-stone-50 text-stone-600 border-stone-200'
              }`}
            >
              Sugerencia
            </button>
          </div>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Asunto"
            className="h-8 text-xs rounded-xl"
          />
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Descripción"
            className="text-xs rounded-xl resize-none"
          />
        </div>
      ) : (
        <div className="space-y-1">
          <p className="text-[12.5px] font-semibold text-stone-900 leading-snug">{title}</p>
          <p className="text-[11.5px] text-stone-600 leading-relaxed whitespace-pre-wrap">{description}</p>
        </div>
      )}

      {/* Botón Confirmar */}
      <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-100">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setStatus('cancelled')}
          disabled={status === 'sending'}
          className="h-7 px-2.5 text-[11px] rounded-lg text-stone-600"
        >
          {language === 'fr' ? 'Annuler' : language === 'en' ? 'Cancel' : 'Cancelar'}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleConfirmSend}
          disabled={status === 'sending'}
          className="h-7 px-3 text-[11px] rounded-lg bg-[#1d2b58] hover:bg-[#152042] text-white gap-1.5"
        >
          {status === 'sending' ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Send size={11} />
          )}
          {language === 'fr'
            ? 'Confirmer et envoyer'
            : language === 'en'
            ? 'Confirm & Send'
            : 'Confirmar y enviar'}
        </Button>
      </div>
    </div>
  );
}
