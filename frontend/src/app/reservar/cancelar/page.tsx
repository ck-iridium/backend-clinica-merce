"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarPlus,
  CalendarX2,
  CheckCircle2,
  MapPin,
} from "lucide-react";
import { useFeedback } from "@/app/contexts/FeedbackContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface AppointmentPreview {
  id: string;
  service_name: string;
  location_name?: string | null;
  date: string;
  time: string;
  status: string;
}

interface CancelResult {
  service_id: string;
  client_name: string;
  client_email: string;
  client_phone: string;
}

export default function CancelarPage() {
  const { showFeedback } = useFeedback();
  const router = useRouter();
  const [id, setId] = useState<string | null>(null);
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [appt, setAppt] = useState<AppointmentPreview | null>(null);
  const [error, setError] = useState("");
  const [cancelResult, setCancelResult] = useState<CancelResult | null>(null);

  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const urlId = queryParams.get("id");
    if (!urlId) {
      setError("No se ha proporcionado un enlace válido.");
      setLoading(false);
      return;
    }
    setId(urlId);

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/automation/cancel/${urlId}`)
      .then((res) => {
        if (!res.ok) throw new Error("La cita no existe o ya fue procesada.");
        return res.json();
      })
      .then((data: AppointmentPreview) => {
        if (data.status === "cancelled" || data.status === "completed") {
          setError("Esta cita ya fue anulada o completada anteriormente.");
        } else {
          setAppt(data);
        }
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleCancel = async () => {
    if (!id) return;
    setCancelling(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/automation/cancel/${id}`,
        { method: "POST" }
      );
      if (!res.ok) {
        throw new Error(
          "No se pudo procesar la cancelación. Por favor, contáctanos."
        );
      }
      const data: CancelResult = await res.json();
      setCancelResult(data);
      setStep(2);
    } catch (e: unknown) {
      const message =
        e instanceof Error ? e.message : "Error inesperado al cancelar.";
      showFeedback({ type: "error", title: "Error", message });
    } finally {
      setCancelling(false);
    }
  };

  const handleRebook = () => {
    if (!cancelResult) return;
    const query = new URLSearchParams({
      srvId: cancelResult.service_id,
      name: cancelResult.client_name,
      email: cancelResult.client_email,
      phone: cancelResult.client_phone,
    }).toString();
    router.push(`/reservar?${query}`);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] font-sans flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white/90 backdrop-blur-xl rounded-[var(--radius-card,1.5rem)] border border-stone-200/70 shadow-[0_10px_40px_-15px_rgba(0,0,0,0.06)] overflow-hidden relative transition-all duration-300">
        <div className="h-1.5 w-full bg-primary" />

        <div className="p-8 md:p-10">
          {loading ? (
            <div className="space-y-6 py-2">
              <div className="flex flex-col items-center gap-3">
                <Skeleton className="h-14 w-14 rounded-full" />
                <Skeleton className="h-7 w-48" />
              </div>
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-4 w-3/4 mx-auto" />
              <div className="space-y-3 pt-2">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-11 w-full rounded-xl" />
              </div>
            </div>
          ) : error ? (
            <div className="text-center animate-in fade-in duration-300">
              <div className="w-14 h-14 bg-stone-100 text-stone-600 rounded-full flex items-center justify-center mx-auto mb-5">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-stone-900 mb-2">
                Aviso
              </h2>
              <p className="text-stone-500 text-sm leading-relaxed mb-8">
                {error}
              </p>
              <Button asChild variant="outline" className="w-full rounded-xl h-11">
                <Link href="/">
                  <ArrowLeft className="w-4 h-4 mr-2" />
                  Volver al inicio
                </Link>
              </Button>
            </div>
          ) : (
            <>
              {step === 1 && appt && (
                <div className="text-center animate-in slide-in-from-bottom-3 fade-in duration-300">
                  <div className="w-14 h-14 bg-primary/10 text-primary rounded-full flex items-center justify-center mx-auto mb-5">
                    <CalendarX2 className="w-6 h-6" />
                  </div>
                  <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 mb-6 tracking-tight">
                    ¿Cancelar tu cita?
                  </h1>

                  <div className="bg-stone-50/80 border border-stone-200/70 rounded-2xl p-5 mb-6 text-left space-y-4">
                    <div>
                      <p className="text-[11px] font-semibold text-stone-400 uppercase tracking-widest mb-1">
                        Tratamiento
                      </p>
                      <p className="font-semibold text-stone-900 text-base sm:text-lg">
                        {appt.service_name}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-stone-200/60">
                      <p className="text-[11px] font-semibold text-stone-400 uppercase tracking-widest mb-1">
                        Fecha reservada
                      </p>
                      <p className="font-semibold text-primary text-base">
                        {appt.date} a las {appt.time}h
                      </p>
                    </div>

                    {appt.location_name && (
                      <div className="pt-3 border-t border-stone-200/60 flex items-center gap-2 text-sm text-stone-600">
                        <MapPin className="w-4 h-4 text-primary shrink-0" />
                        <span>{appt.location_name}</span>
                      </div>
                    )}
                  </div>

                  <p className="text-stone-500 text-sm leading-relaxed mb-8">
                    Esta acción es irreversible y tu hueco quedará libre para
                    otra persona.
                  </p>

                  <div className="flex flex-col gap-3">
                    <Button
                      onClick={handleCancel}
                      disabled={cancelling}
                      className="w-full h-12 rounded-xl bg-stone-900 text-white hover:bg-stone-800 font-semibold transition-all duration-300"
                    >
                      {cancelling ? "Procesando..." : "Sí, Cancelar Cita"}
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      className="w-full h-11 rounded-xl border-stone-200 text-stone-600 hover:bg-stone-50"
                    >
                      <Link href="/">No, mantener mi cita</Link>
                    </Button>
                  </div>
                </div>
              )}

              {step === 2 && cancelResult && (
                <div className="text-center animate-in zoom-in-95 fade-in duration-300">
                  <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-5 ring-4 ring-emerald-50/70">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 mb-2 tracking-tight">
                    Cita Cancelada
                  </h1>
                  <p className="text-stone-500 text-sm leading-relaxed mb-8">
                    Tu solicitud se ha procesado correctamente. El equipo ha
                    sido notificado.
                  </p>

                  <div className="border-t border-stone-200/70 pt-7">
                    <h3 className="font-semibold text-stone-900 mb-1.5">
                      ¿Quieres buscar otro hueco?
                    </h3>
                    <p className="text-sm text-stone-500 mb-6">
                      Puedes reactivar tu reserva rápidamente eligiendo un nuevo
                      día. Usaremos tus datos previos.
                    </p>

                    <div className="flex flex-col gap-3">
                      <Button
                        onClick={handleRebook}
                        className="w-full h-12 rounded-xl bg-primary text-primary-foreground hover:opacity-90 font-semibold transition-all duration-300 shadow-sm"
                      >
                        <CalendarPlus className="w-4 h-4 mr-2" />
                        Agendar de nuevo
                      </Button>
                      <Button
                        asChild
                        variant="ghost"
                        className="w-full h-11 rounded-xl text-stone-500 hover:text-stone-800"
                      >
                        <Link href="/">Volver al inicio</Link>
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
