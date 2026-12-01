"use client"

import React from 'react';

interface OnboardingHeaderProps {
  step: number;
  totalSteps: number;
  planType?: string;
}

const STEP_META: Record<number, { title: string; subtitle: string }> = {
  1: {
    title: "Tu Negocio y Estilo",
    subtitle: "Personaliza cómo te verán tus clientes desde el primer día",
  },
  2: {
    title: "Cómo Trabajas y Horarios",
    subtitle: "Dónde atiendes, reservas y tu horario habitual",
  },
  3: {
    title: "Tu Portal Listo",
    subtitle: "Preparamos tu catálogo inicial y entramos a tu panel",
  },
};

export const OnboardingHeader: React.FC<OnboardingHeaderProps> = ({
  step,
  totalSteps,
  planType = 'pro',
}) => {
  const meta = STEP_META[step] || {
    title: "Configuración Inicial",
    subtitle: "Preparamos tu espacio en menos de un minuto",
  };

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-7 font-sans">
      <div>
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[10px] font-black uppercase tracking-[0.25em] text-[#d4af37]">
            Bienvenida a ProBookia
          </span>
          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-stone-900 text-[#d4af37] border border-[#d4af37]/30">
            Plan {planType.toUpperCase()}
          </span>
        </div>
        <h1 className="font-serif text-2xl md:text-3xl font-bold text-stone-900 tracking-tight transition-all duration-300">
          {meta.title}
        </h1>
        <p className="text-xs text-stone-500 mt-1">{meta.subtitle}</p>
      </div>

      <div className="flex items-center gap-3 self-start md:self-auto bg-[#FAF9F5] px-3.5 py-2 rounded-2xl border border-stone-200/70">
        <span className="text-stone-500 text-xs font-semibold whitespace-nowrap">
          Paso {step} de {totalSteps}
        </span>
        <div className="flex items-center gap-1.5">
          {Array.from({ length: totalSteps }).map((_, index) => {
            const s = index + 1;
            return (
              <div
                key={s}
                className={`h-1.5 rounded-full transition-all duration-500 ${
                  s === step
                    ? 'w-7 bg-[#d4af37] shadow-[0_0_10px_rgba(212,175,55,0.4)]'
                    : s < step
                    ? 'w-3.5 bg-stone-900'
                    : 'w-2 bg-stone-200'
                }`}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
};
