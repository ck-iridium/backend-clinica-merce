"use client"

import React, { useState, useRef } from 'react';
import {
  Building2,
  Home,
  Sparkles,
  MapPin,
  Phone,
  Globe,
  CalendarCheck,
  Clock,
  Coffee,
  Check,
} from 'lucide-react';

interface StepOperationsAndScheduleProps {
  workModality: string;
  setWorkModality: (val: string) => void;
  locationAddress: string;
  setLocationAddress: (val: string) => void;
  locationPhone: string;
  setLocationPhone: (val: string) => void;
  operationsCenterAddress: string;
  setOperationsCenterAddress: (val: string) => void;
  maxCoverageRadiusKm: number;
  setMaxCoverageRadiusKm: (val: number) => void;
  allowOnlineBooking: boolean;
  setAllowOnlineBooking: (val: boolean) => void;
  workingDays: number[];
  toggleWorkingDay: (day: number) => void;
  openTime: string;
  setOpenTime: (val: string) => void;
  closeTime: string;
  setCloseTime: (val: string) => void;
  hasLunchBreak: boolean;
  setHasLunchBreak: (val: boolean) => void;
  lunchStart: string;
  setLunchStart: (val: string) => void;
  lunchEnd: string;
  setLunchEnd: (val: string) => void;
}

const DAYS = [
  { label: 'Lun', val: 1 },
  { label: 'Mar', val: 2 },
  { label: 'Mié', val: 3 },
  { label: 'Jue', val: 4 },
  { label: 'Vie', val: 5 },
  { label: 'Sáb', val: 6 },
  { label: 'Dom', val: 7 },
];

const MODALITIES = [
  { id: 'clinic_only', label: 'En mi local / centro', icon: Building2 },
  { id: 'home_only', label: 'A domicilio', icon: Home },
  { id: 'both', label: 'Ambos', icon: Sparkles },
];

export const StepOperationsAndSchedule: React.FC<StepOperationsAndScheduleProps> = ({
  workModality,
  setWorkModality,
  locationAddress,
  setLocationAddress,
  locationPhone,
  setLocationPhone,
  operationsCenterAddress,
  setOperationsCenterAddress,
  maxCoverageRadiusKm,
  setMaxCoverageRadiusKm,
  allowOnlineBooking,
  setAllowOnlineBooking,
  workingDays,
  toggleWorkingDay,
  openTime,
  setOpenTime,
  closeTime,
  setCloseTime,
  hasLunchBreak,
  setHasLunchBreak,
  lunchStart,
  setLunchStart,
  lunchEnd,
  setLunchEnd,
}) => {
  const [suggestions, setSuggestions] = useState<Array<{ id: number; display_name: string }>>([]);
  const [activeField, setActiveField] = useState<'clinic' | 'home' | null>(null);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleAddressSearch = (val: string, field: 'clinic' | 'home') => {
    if (field === 'clinic') setLocationAddress(val);
    else setOperationsCenterAddress(val);

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (val.trim().length < 3) {
      setSuggestions([]);
      setActiveField(null);
      return;
    }

    setActiveField(field);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(val)}&limit=4&addressdetails=1&countrycodes=es,fr`
        );
        if (res.ok) {
          const data = await res.json();
          setSuggestions(
            data.map((item: any) => ({ id: item.place_id, display_name: item.display_name }))
          );
        }
      } catch {
        // silent autocomplete failure
      }
    }, 350);
  };

  const selectSuggestion = (displayName: string, field: 'clinic' | 'home') => {
    if (field === 'clinic') setLocationAddress(displayName);
    else setOperationsCenterAddress(displayName);
    setSuggestions([]);
    setActiveField(null);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 font-sans">
      {/* 1. Dónde atiendes */}
      <div className="space-y-2.5">
        <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 block">
          1. ¿Dónde atiendes a tus clientes?
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {MODALITIES.map((mod) => {
            const Icon = mod.icon;
            const active = workModality === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setWorkModality(mod.id)}
                className={`p-3.5 rounded-2xl border text-left transition-all flex items-center gap-3 cursor-pointer ${
                  active
                    ? 'bg-stone-900 text-white border-[#d4af37] shadow-md'
                    : 'bg-[#FAF9F5]/70 border-stone-200/80 text-stone-700 hover:bg-white hover:border-stone-300'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#d4af37]/20 text-[#d4af37]' : 'bg-white text-stone-500 border border-stone-200/70'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold">{mod.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Dirección & Teléfono */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
        {(workModality === 'clinic_only' || workModality === 'both') && (
          <div className="sm:col-span-8 space-y-1.5 relative">
            <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 block">
              Dirección de tu centro *
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-[#d4af37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={locationAddress}
                onChange={(e) => handleAddressSearch(e.target.value, 'clinic')}
                placeholder="Ej. Calle Velázquez 45, Madrid"
                className="w-full bg-[#FAF9F5]/60 border border-stone-200/80 rounded-2xl pl-10 pr-4 py-3 text-xs font-semibold text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#d4af37]/20 focus:border-[#d4af37] focus:bg-white transition-all"
              />
            </div>
            {activeField === 'clinic' && suggestions.length > 0 && (
              <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl overflow-hidden">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectSuggestion(s.display_name, 'clinic')}
                    className="w-full text-left px-4 py-2.5 text-xs text-stone-700 hover:bg-[#FAF9F5] border-b border-stone-100 last:border-none truncate"
                  >
                    {s.display_name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {(workModality === 'home_only' || workModality === 'both') && (
          <div className={`${workModality === 'home_only' ? 'sm:col-span-8' : 'sm:col-span-12'} space-y-1.5 relative`}>
            <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 block">
              Zona base a domicilio * (Radio: {maxCoverageRadiusKm} km)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Home className="w-4 h-4 text-[#d4af37] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={operationsCenterAddress}
                  onChange={(e) => handleAddressSearch(e.target.value, 'home')}
                  placeholder="Tu ciudad o código postal de salida"
                  className="w-full bg-[#FAF9F5]/60 border border-stone-200/80 rounded-2xl pl-10 pr-4 py-3 text-xs font-semibold text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#d4af37]/20 focus:border-[#d4af37] focus:bg-white transition-all"
                />
              </div>
              <div className="flex items-center gap-2 bg-[#FAF9F5] border border-stone-200/80 rounded-2xl px-3 py-2">
                <span className="text-[11px] font-semibold text-stone-500 whitespace-nowrap">Radio:</span>
                <input
                  type="range"
                  min={2}
                  max={60}
                  value={maxCoverageRadiusKm}
                  onChange={(e) => setMaxCoverageRadiusKm(Number(e.target.value))}
                  className="w-20 accent-[#d4af37]"
                />
                <span className="text-xs font-bold text-stone-800 w-10 text-right">{maxCoverageRadiusKm}km</span>
              </div>
            </div>
            {activeField === 'home' && suggestions.length > 0 && (
              <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-stone-200 rounded-2xl shadow-xl overflow-hidden">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectSuggestion(s.display_name, 'home')}
                    className="w-full text-left px-4 py-2.5 text-xs text-stone-700 hover:bg-[#FAF9F5] border-b border-stone-100 last:border-none truncate"
                  >
                    {s.display_name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="sm:col-span-4 space-y-1.5">
          <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 block">
            Teléfono de citas
          </label>
          <div className="relative">
            <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="tel"
              value={locationPhone}
              onChange={(e) => setLocationPhone(e.target.value)}
              placeholder="Ej. 612 345 678"
              className="w-full bg-[#FAF9F5]/60 border border-stone-200/80 rounded-2xl pl-10 pr-4 py-3 text-xs font-semibold text-stone-900 placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#d4af37]/20 focus:border-[#d4af37] focus:bg-white transition-all"
            />
          </div>
        </div>
      </div>

      {/* 3. Modalidad de Reservas (Online vs Teléfono) */}
      <div className="space-y-2.5">
        <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 block">
          2. ¿Cómo prefieres recibir las reservas?
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setAllowOnlineBooking(true)}
            className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
              allowOnlineBooking
                ? 'bg-[#FAF9F5] border-[#d4af37] ring-1 ring-[#d4af37]/30 shadow-xs'
                : 'bg-white border-stone-200/80 hover:border-stone-300'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                allowOnlineBooking ? 'bg-stone-900 text-[#d4af37]' : 'bg-stone-100 text-stone-500'
              }`}
            >
              <Globe className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-900">Reservas Online 24/7</span>
                {allowOnlineBooking && <Check className="w-4 h-4 text-[#d4af37]" />}
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                Tus clientes eligen día, hora y servicio directamente desde tu web.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setAllowOnlineBooking(false)}
            className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
              !allowOnlineBooking
                ? 'bg-[#FAF9F5] border-[#d4af37] ring-1 ring-[#d4af37]/30 shadow-xs'
                : 'bg-white border-stone-200/80 hover:border-stone-300'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                !allowOnlineBooking ? 'bg-stone-900 text-[#d4af37]' : 'bg-stone-100 text-stone-500'
              }`}
            >
              <CalendarCheck className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-900">Solo Teléfono / Agenda Interna</span>
                {!allowOnlineBooking && <Check className="w-4 h-4 text-[#d4af37]" />}
              </div>
              <p className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                Muestra tu web y servicios, pero las citas se confirman por teléfono o WhatsApp.
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* 4. Días y Horario habitual */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF9F5]/80 border border-stone-200/80 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label className="text-[10px] font-black uppercase tracking-[0.2em] text-stone-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#d4af37]" />
            3. Tu horario habitual
          </label>
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d) => {
              const active = workingDays.includes(d.val);
              return (
                <button
                  key={d.val}
                  type="button"
                  onClick={() => toggleWorkingDay(d.val)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-stone-900 text-white shadow-2xs'
                      : 'bg-white text-stone-500 border border-stone-200 hover:border-stone-300'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-stone-500 uppercase">Apertura</span>
            <input
              type="time"
              value={openTime}
              onChange={(e) => setOpenTime(e.target.value)}
              className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-900 focus:outline-none focus:border-[#d4af37]"
            />
          </div>
          <div className="space-y-1">
            <span className="text-[10px] font-bold text-stone-500 uppercase">Cierre</span>
            <input
              type="time"
              value={closeTime}
              onChange={(e) => setCloseTime(e.target.value)}
              className="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs font-bold text-stone-900 focus:outline-none focus:border-[#d4af37]"
            />
          </div>

          <div className="col-span-2 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasLunchBreak}
                onChange={(e) => setHasLunchBreak(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-[#d4af37] focus:ring-[#d4af37]"
              />
              <Coffee className="w-3.5 h-3.5 text-[#d4af37]" />
              <span>Descanso al mediodía</span>
            </label>

            {hasLunchBreak && (
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={lunchStart}
                  onChange={(e) => setLunchStart(e.target.value)}
                  className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-900 focus:outline-none focus:border-[#d4af37]"
                />
                <span className="text-stone-400 text-xs">-</span>
                <input
                  type="time"
                  value={lunchEnd}
                  onChange={(e) => setLunchEnd(e.target.value)}
                  className="bg-white border border-stone-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-stone-900 focus:outline-none focus:border-[#d4af37]"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
