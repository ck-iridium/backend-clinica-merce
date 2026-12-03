"use client";

import Link from "next/link";
import { ArrowLeft, CalendarPlus, CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ReservaCancelada() {
  return (
    <div className="min-h-screen bg-[#FAF9F6] font-sans flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white/90 backdrop-blur-xl rounded-[var(--radius-card,1.5rem)] border border-stone-200/70 shadow-[0_10px_40px_-15px_rgba(0,0,0,0.06)] overflow-hidden text-center animate-in fade-in zoom-in-95 duration-300">
        <div className="h-1.5 w-full bg-primary" />

        <div className="p-8 md:p-10">
          <div className="w-14 h-14 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-5">
            <CreditCard className="w-6 h-6" />
          </div>

          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 mb-3 tracking-tight">
            Pago no finalizado
          </h1>

          <p className="text-stone-500 text-sm leading-relaxed mb-8">
            No se ha realizado ningún cargo en tu tarjeta. El horario
            seleccionado ha quedado libre por si quieres intentarlo de nuevo o
            elegir otro momento.
          </p>

          <div className="flex flex-col gap-3">
            <Button
              asChild
              className="w-full h-12 rounded-xl bg-primary text-primary-foreground hover:opacity-90 font-semibold transition-all duration-300 shadow-sm"
            >
              <Link href="/reservar">
                <CalendarPlus className="w-4 h-4 mr-2" />
                Volver a intentar la reserva
              </Link>
            </Button>

            <Button
              asChild
              variant="ghost"
              className="w-full h-11 rounded-xl text-stone-500 hover:text-stone-800"
            >
              <Link href="/">
                <ArrowLeft className="w-4 h-4 mr-2" />
                Volver al inicio
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
