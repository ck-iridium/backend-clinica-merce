'use client';

import React, { useState, RefObject } from 'react';
import { Bot, ZoomIn, ExternalLink, X, Lightbulb, Wrench, MessageCircle } from 'lucide-react';
import ChromaticOrb from './ChromaticOrb';
import SupportTicketDraftCard, { TicketDraftPayload } from './SupportTicketDraftCard';
import CopilotVisualListCard, { CopilotVisualList } from './CopilotVisualListCard';

interface Message {
  role: 'user' | 'model';
  content: string;
  visualLists?: CopilotVisualList[];
}

interface CopilotMessagesProps {
  messages: Message[];
  isLoading: boolean;
  messagesEndRef: RefObject<HTMLDivElement>;
  onSendMessage?: (text: string) => void;
  onNavigateUrl?: (url: string) => void;
  userAvatarUrl?: string | null;
  userName?: string | null;
  language?: string;
  planType?: string | null;
}

interface ParsedMessageResult {
  text: string;
  options: { label: string; value: string }[];
  attachedImage: {
    name: string;
    url: string;
  } | null;
  ticketDraft: TicketDraftPayload | null;
}

export default function CopilotMessages({
  messages,
  isLoading,
  messagesEndRef,
  onSendMessage,
  onNavigateUrl,
  userAvatarUrl,
  userName,
  language = 'es',
  planType,
}: CopilotMessagesProps) {
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const [zoomImageName, setZoomImageName] = useState<string>('');

  // Función para parsear texto del mensaje, extraer opciones y detectar imágenes adjuntas
  const parseMessage = (content: any): ParsedMessageResult => {
    let rawContent =
      typeof content === 'string'
        ? content
        : (content && typeof content === 'object'
            ? JSON.stringify(content)
            : (content ? String(content) : ''));
    let attachedImage: { name: string; url: string } | null = null;

    // 1. Detectar imagen adjunta con formato institucional
    const fullImgRegex = /\[(?:Imagen adjunta|Image jointe|Attached image):\s*"([^"]+)"\]\s*(?:\r?\n)?\s*URL de la imagen:\s*(https?:\/\/[^\s\n\)]+)/i;
    const fullMatch = rawContent.match(fullImgRegex);

    if (fullMatch) {
      attachedImage = {
        name: fullMatch[1].trim(),
        url: fullMatch[2].trim(),
      };
      rawContent = rawContent.replace(fullImgRegex, '').trim();
    } else {
      // Fallback: detectar cualquier línea con "URL de la imagen: https://..."
      const fallbackUrlRegex = /URL de la imagen:\s*(https?:\/\/[^\s\n\)]+)/i;
      const fallbackMatch = rawContent.match(fallbackUrlRegex);
      if (fallbackMatch) {
        attachedImage = {
          name: 'Captura adjunta',
          url: fallbackMatch[1].trim(),
        };
        rawContent = rawContent.replace(fallbackUrlRegex, '').trim();
        rawContent = rawContent.replace(/\[(?:Imagen adjunta|Image jointe|Attached image):[^\]]+\]/gi, '').trim();
      }
    }

    // 2. Extraer borrador de ticket <TICKET_DRAFT>...</TICKET_DRAFT> (con fallback a [[TICKET_DRAFT]])
    let ticketDraft: TicketDraftPayload | null = null;
    const xmlTicketRegex = /<TICKET_DRAFT>([\s\S]*?)<\/TICKET_DRAFT>/i;
    const bracketTicketRegex = /\[\[TICKET_DRAFT\]\]([\s\S]*?)\[\[\/TICKET_DRAFT\]\]/i;
    const ticketMatch = rawContent.match(xmlTicketRegex) || rawContent.match(bracketTicketRegex);
    if (ticketMatch && ticketMatch[1]) {
      try {
        ticketDraft = JSON.parse(ticketMatch[1].trim());
      } catch (e) {
        console.warn('Error parsing ticket draft JSON:', e);
      }
      rawContent = rawContent.replace(xmlTicketRegex, '').replace(bracketTicketRegex, '').trim();
    }

    // 3. Extraer opciones interactivas de botones [OPTION: Label | Value]
    const options: { label: string; value: string }[] = [];
    const optionRegex = /\[OPTION:\s*([^|\]]+)\s*\|\s*([^\]]+)\]/g;
    let match;
    while ((match = optionRegex.exec(rawContent)) !== null) {
      options.push({
        label: match[1].trim(),
        value: match[2].trim(),
      });
    }

    const cleanText = rawContent.replace(optionRegex, '').trim();

    return {
      text: cleanText,
      options,
      attachedImage,
      ticketDraft,
    };
  };

  const buildChatSnapshot = (upToIndex: number) => {
    return messages
      .slice(Math.max(0, upToIndex - 5), upToIndex + 1)
      .map((m) => {
        const text =
          typeof m?.content === 'string'
            ? m.content
            : (m?.content && typeof m.content === 'object'
                ? JSON.stringify(m.content)
                : String(m?.content || ''));
        return `${m.role === 'user' ? 'Tenant' : 'Copilot'}: ${text
          .replace(/<TICKET_DRAFT>[\s\S]*?<\/TICKET_DRAFT>/gi, '')
          .replace(/\[\[TICKET_DRAFT\]\][\s\S]*?\[\[\/TICKET_DRAFT\]\]/gi, '')}`;
      })
      .join('\n')
      .slice(0, 2000);
  };

  const vipWhatsappRaw = process.env.NEXT_PUBLIC_VIP_WHATSAPP || process.env.NEXT_PUBLIC_BIZUM_PHONE || '+34630338538';
  const vipWhatsappClean = vipWhatsappRaw.replace(/[^0-9]/g, '');
  const vipWhatsappUrl = `https://wa.me/${vipWhatsappClean}?text=${encodeURIComponent(
    language === 'fr'
      ? `Bonjour Juan, j'ai besoin d'une assistance VIP directe sur ProBookia.`
      : language === 'en'
      ? `Hi Juan, I need direct VIP support on ProBookia.`
      : `Hola Juan, soy cliente Plan Élite y necesito soporte VIP directo en ProBookia.`
  )}`;

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#FAFAFA] hide-scroll select-text">
        {messages.map((msg, index) => {
          const isAI = msg.role === 'model';
          const { text, options, attachedImage, ticketDraft } = parseMessage(msg.content);

          const cleanDisplayName =
            userName?.replace(/^Modo Soporte:\s*/i, '').trim() || 'Tú';
          const initials =
            cleanDisplayName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase())
              .join('') || 'TÚ';

          return (
            <div
              key={index}
              className={`flex gap-2.5 max-w-[88%] ${isAI ? 'self-start' : 'self-end ml-auto flex-row-reverse'} animate-in fade-in duration-200`}
            >
              {isAI ? (
                /* Bot Avatar: Esfera Cromática IA en Movimiento Animado (Agentic Orb) */
                <div className="shrink-0 mt-0.5" title="Co-Piloto AI">
                  <ChromaticOrb size="sm" />
                </div>
              ) : (
                /* User Avatar: Círculo de 40px con foto real del perfil o iniciales */
                <div
                  className="w-10 h-10 rounded-full border border-stone-200/90 shadow-sm shrink-0 mt-0.5 overflow-hidden ring-2 ring-stone-900/5 bg-stone-900 flex items-center justify-center relative select-none"
                  title={cleanDisplayName}
                >
                  {userAvatarUrl ? (
                    <img
                      src={userAvatarUrl}
                      alt={cleanDisplayName}
                      className="w-full h-full object-cover rounded-full"
                    />
                  ) : (
                    <span className="text-[12px] font-serif font-medium text-amber-200/90 tracking-wider">
                      {initials}
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-1.5 max-w-full">
                <div
                  className={`p-3.5 text-[12.5px] leading-relaxed shadow-xs transition-all duration-300 ${
                    isAI
                      ? 'bg-white text-stone-800 border border-stone-200/70 rounded-2xl rounded-tl-xs font-normal'
                      : 'bg-stone-900 text-white rounded-2xl rounded-tr-xs font-normal'
                  }`}
                >
                  {/* Miniatura visual de la imagen adjunta */}
                  {attachedImage && (
                    <div className="mb-2">
                      <div className="relative group/img overflow-hidden rounded-xl border border-white/15 bg-black/20 shadow-sm max-w-[260px] sm:max-w-[290px]">
                        <img
                          src={attachedImage.url}
                          alt={attachedImage.name}
                          onClick={() => {
                            setZoomImageUrl(attachedImage.url);
                            setZoomImageName(attachedImage.name);
                          }}
                          className="w-full max-h-52 object-cover sm:object-contain rounded-xl cursor-zoom-in hover:scale-[1.03] transition-transform duration-300 bg-stone-900/50"
                        />
                        <div
                          onClick={() => {
                            setZoomImageUrl(attachedImage.url);
                            setZoomImageName(attachedImage.name);
                          }}
                          className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover/img:opacity-100 transition-opacity flex items-end justify-between p-2 cursor-zoom-in"
                        >
                          <span className="text-[10px] text-white/95 font-medium truncate flex items-center gap-1.5">
                            <ZoomIn size={12} className="text-[#FF6B00]" />
                            <span className="truncate max-w-[170px]">{attachedImage.name}</span>
                          </span>
                          <span className="text-[9px] text-stone-300 bg-black/50 px-1.5 py-0.5 rounded-md">
                            Ampliar
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Texto limpio del mensaje */}
                  {text && <div className="whitespace-pre-wrap">{text}</div>}
                </div>

                {isAI && ticketDraft && (
                  <SupportTicketDraftCard
                    draft={ticketDraft}
                    language={language}
                    userName={userName}
                    chatContext={buildChatSnapshot(index)}
                  />
                )}

                {isAI && msg.visualLists && msg.visualLists.length > 0 && (
                  <div className="flex flex-col gap-2 w-full">
                    {msg.visualLists.map((vList, vIdx) => (
                      <CopilotVisualListCard
                        key={`${index}-vlist-${vIdx}`}
                        list={vList}
                        onNavigateUrl={onNavigateUrl}
                        onSendMessage={onSendMessage}
                      />
                    ))}
                  </div>
                )}

                {isAI && index === 0 && messages.length === 1 && (
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSendMessage?.(
                          language === 'fr'
                            ? 'Je souhaite suggérer une nouvelle fonctionnalité'
                            : language === 'en'
                            ? 'I would like to suggest a new feature'
                            : 'Quiero sugerir una nueva función para ProBookia'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-amber-200/80 bg-amber-50/70 text-[11px] font-medium text-amber-900 hover:bg-amber-100/70 transition-colors"
                    >
                      <Lightbulb size={12} className="text-[#FF6B00] shrink-0" />
                      <span>
                        {language === 'fr'
                          ? 'Suggérer une fonction'
                          : language === 'en'
                          ? 'Suggest a feature'
                          : 'Sugerir nueva función'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendMessage?.(
                          language === 'fr'
                            ? "J'ai un problème technique et j'ai besoin d'aide"
                            : language === 'en'
                            ? 'I have a technical issue and need support'
                            : 'Tengo un problema técnico y necesito abrir un ticket'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-stone-200/90 bg-white text-[11px] font-medium text-stone-700 hover:border-stone-300 hover:bg-stone-50 transition-colors"
                    >
                      <Wrench size={12} className="text-stone-500 shrink-0" />
                      <span>
                        {language === 'fr'
                          ? 'Signaler un problème'
                          : language === 'en'
                          ? 'Report an issue'
                          : 'Reportar problema'}
                      </span>
                    </button>
                    {planType === 'gold' && (
                      <a
                        href={vipWhatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#D4AF37]/40 bg-stone-900 text-[11px] font-medium text-[#FAF8F2] hover:bg-stone-800 transition-colors"
                      >
                        <MessageCircle size={12} className="text-[#D4AF37] shrink-0" />
                        <span>
                          {language === 'fr'
                            ? 'WhatsApp VIP Direct'
                            : language === 'en'
                            ? 'VIP Direct WhatsApp'
                            : 'Soporte VIP WhatsApp'}
                        </span>
                      </a>
                    )}
                  </div>
                )}

                {isAI && options.length > 0 && (
                  <div className="flex flex-col gap-1.5 mt-1 w-full">
                    {options.map((opt, i) => (
                      <button
                        key={i}
                        onClick={() => onSendMessage?.(opt.value)}
                        className="w-full text-left px-3.5 py-2 rounded-xl border border-stone-200/80 bg-white text-[11.5px] font-medium text-stone-700 hover:border-[#FF6B00] hover:bg-orange-50/30 active:scale-[0.98] transition-all duration-200 flex items-center gap-2 shadow-xs"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] shrink-0 animate-pulse" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Indicador de carga */}
        {isLoading && (
          <div className="flex gap-2.5 max-w-[88%] self-start animate-in fade-in duration-200">
            <div className="w-8 h-8 rounded-xl bg-white border border-orange-200 flex items-center justify-center text-[#FF6B00] shrink-0 shadow-xs mt-0.5">
              <Bot size={16} />
            </div>
            <div className="px-3.5 py-2.5 bg-white border border-stone-200/70 rounded-2xl rounded-tl-xs text-[10px] text-stone-400 font-semibold uppercase tracking-wider flex items-center gap-1.5 shadow-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6B00] animate-bounce" style={{ animationDelay: '300ms' }} />
              <span className="ml-1 text-[11px] text-stone-400 font-normal normal-case">Escribiendo...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Visor Lightbox Modal para ampliar capturas de pantalla */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] bg-stone-900 border border-stone-700/70 rounded-3xl overflow-hidden shadow-2xl flex flex-col animate-in zoom-in-95 duration-200"
          >
            {/* Barra superior del visor */}
            <div className="flex items-center justify-between px-4 py-3 bg-stone-950/80 border-b border-stone-800 text-stone-200">
              <span className="text-xs font-medium truncate max-w-md text-stone-300">
                {zoomImageName || 'Vista previa de captura'}
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={zoomImageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-xl hover:bg-stone-800 text-stone-300 hover:text-white transition-colors"
                  title="Abrir en pestaña nueva"
                >
                  <ExternalLink size={16} />
                </a>
                <button
                  type="button"
                  onClick={() => setZoomImageUrl(null)}
                  className="p-1.5 rounded-xl hover:bg-stone-800 text-stone-300 hover:text-white transition-colors"
                  title="Cerrar vista previa"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Imagen ampliada */}
            <div className="p-2 flex items-center justify-center overflow-auto max-h-[calc(90vh-60px)]">
              <img
                src={zoomImageUrl}
                alt={zoomImageName || 'Captura'}
                className="max-w-full max-h-[80vh] object-contain rounded-2xl"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
