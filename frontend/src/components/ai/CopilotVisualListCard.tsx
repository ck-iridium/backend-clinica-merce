'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FolderOpen,
  Layers,
  MessageSquarePlus,
  Search,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export interface CopilotVisualListItem {
  id?: string | null;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  secondary_badge?: string | null;
  action_url?: string | null;
  action_prompt?: string | null;
}

export interface CopilotVisualList {
  title: string;
  summary?: string | null;
  kind?: 'services' | 'categories' | 'appointments' | string;
  items: CopilotVisualListItem[];
}

interface CopilotVisualListCardProps {
  list: CopilotVisualList;
  onNavigateUrl?: (url: string) => void;
  onSendMessage?: (text: string) => void;
}

export default function CopilotVisualListCard({
  list,
  onNavigateUrl,
  onSendMessage,
}: CopilotVisualListCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [query, setQuery] = useState('');

  const items = list.items || [];
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = [
        item.title,
        item.subtitle || '',
        item.badge || '',
        item.secondary_badge || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, query]);

  if (items.length === 0) return null;

  const KindIcon =
    list.kind === 'appointments'
      ? Calendar
      : list.kind === 'categories'
      ? FolderOpen
      : Layers;

  return (
    <div className="mt-1.5 w-full rounded-2xl border border-stone-200/90 bg-white/95 shadow-sm overflow-hidden transition-all duration-300">
      {/* Cabecera de la tarjeta */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 bg-[#FAFAFA] border-b border-stone-100 flex items-center justify-between gap-2 text-left hover:bg-stone-50 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-[#D4AF37]/15 text-[#9a7b18] flex items-center justify-center shrink-0">
            <KindIcon className="w-3.5 h-3.5" />
          </span>
          <span className="font-serif text-[12.5px] font-semibold text-stone-900 truncate">
            {list.title}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Badge
            variant="secondary"
            className="text-[10px] font-semibold bg-stone-100 text-stone-700 border border-stone-200/70 px-2 py-0.5 rounded-lg"
          >
            {list.summary || `${items.length}`}
          </Badge>
          {isExpanded ? (
            <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
          )}
        </div>
      </button>

      {isExpanded && (
        <div className="flex flex-col">
          {items.length > 6 && (
            <div className="px-3 py-2 border-b border-stone-100 bg-white">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filtrar en esta lista..."
                  className="h-7 pl-8 pr-2.5 text-[11.5px] rounded-xl border-stone-200 bg-[#FAFAFA] focus-visible:ring-1 focus-visible:ring-[#D4AF37]"
                />
              </div>
            </div>
          )}

          <div className="max-h-72 overflow-y-auto divide-y divide-stone-100">
            {filteredItems.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-[11.5px] text-stone-400">
                No hay coincidencias para &ldquo;{query}&rdquo;.
              </div>
            ) : (
              filteredItems.map((item, idx) => (
                <div
                  key={item.id || `${item.title}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-[#FAFAFA] transition-colors group"
                >
                  {/* Acción principal: abrir ficha de edición / ruta */}
                  <button
                    type="button"
                    onClick={() => {
                      if (item.action_url && onNavigateUrl) {
                        onNavigateUrl(item.action_url);
                      } else if (item.action_prompt && onSendMessage) {
                        onSendMessage(item.action_prompt);
                      }
                    }}
                    title={item.action_url ? 'Abrir ficha para editar' : item.title}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] font-medium text-stone-800 group-hover:text-stone-950 truncate">
                          {item.title}
                        </span>
                        {item.action_url && (
                          <ExternalLink className="w-3 h-3 text-stone-300 group-hover:text-[#D4AF37] shrink-0 transition-colors" />
                        )}
                      </div>
                      {item.subtitle && (
                        <p className="text-[10.5px] text-stone-400 truncate mt-0.5">
                          {item.subtitle}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.secondary_badge && (
                        <span className="text-[9.5px] font-medium px-1.5 py-0.5 rounded-md bg-stone-100 text-stone-600 border border-stone-200/60">
                          {item.secondary_badge}
                        </span>
                      )}
                      {item.badge && (
                        <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg bg-[#D4AF37]/15 text-[#8a6d12]">
                          {item.badge}
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Acción secundaria: preguntar o pedir cambios al Co-Piloto en el chat */}
                  {onSendMessage && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSendMessage(
                          item.action_prompt || `Quiero consultar o editar '${item.title}'`
                        );
                      }}
                      title="Preguntar o pedir cambios al Co-Piloto sobre este ítem"
                      aria-label={`Preguntar al Co-Piloto sobre ${item.title}`}
                      className="h-7 w-7 rounded-xl text-stone-400 hover:text-[#FF6B00] hover:bg-orange-50/70 shrink-0"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
