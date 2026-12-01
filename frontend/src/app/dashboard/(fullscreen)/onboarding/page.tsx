"use client"

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';

import { OnboardingHeader } from '@/components/onboarding/OnboardingHeader';
import { StepIdentity } from '@/components/onboarding/StepIdentity';
import { StepOperationsAndSchedule } from '@/components/onboarding/StepOperationsAndSchedule';
import { StepProvisioning } from '@/components/onboarding/StepProvisioning';
import { OnboardingFooter } from '@/components/onboarding/OnboardingFooter';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export default function DashboardOnboardingPage() {
  const router = useRouter();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [planType, setPlanType] = useState('pro');

  // Paso 1: Identidad
  const [clinicName, setClinicName] = useState('');
  const [selectedSector, setSelectedSector] = useState('Estética y Bienestar');
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [themePalette, setThemePalette] = useState('dorado-antracita');
  const [accentColorPrimary, setAccentColorPrimary] = useState('#D4AF37');
  const [accentColorSecondary, setAccentColorSecondary] = useState('#1C1917');

  // Paso 2: Modalidad, Dirección, Reservas y Horarios
  const [workModality, setWorkModality] = useState('clinic_only');
  const [locationAddress, setLocationAddress] = useState('');
  const [locationPhone, setLocationPhone] = useState('');
  const [operationsCenterAddress, setOperationsCenterAddress] = useState('');
  const [maxCoverageRadiusKm, setMaxCoverageRadiusKm] = useState(10);
  const [allowOnlineBooking, setAllowOnlineBooking] = useState(true);
  const [openTime, setOpenTime] = useState('09:30');
  const [closeTime, setCloseTime] = useState('20:00');
  const [workingDays, setWorkingDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [hasLunchBreak, setHasLunchBreak] = useState(false);
  const [lunchStart, setLunchStart] = useState('14:00');
  const [lunchEnd, setLunchEnd] = useState('16:00');

  // Paso 3: Catálogo inicial
  const [loadDemoData, setLoadDemoData] = useState(true);

  const totalSteps = 3;

  useEffect(() => {
    const fetchTenantDetails = async () => {
      try {
        const [settingsRes, limitsRes] = await Promise.all([
          fetch(`${API_URL}/settings/`, { cache: 'no-store' }),
          fetch(`${API_URL}/settings/limits`, { cache: 'no-store' })
        ]);

        if (settingsRes.ok) {
          const s = await settingsRes.json();
          if (s.clinic_name) setClinicName(s.clinic_name);
        }

        if (limitsRes.ok) {
          const l = await limitsRes.json();
          if (l.plan) setPlanType(l.plan.toLowerCase());
        }
      } catch (err) {
        console.warn('DashboardOnboardingPage: No se pudo precargar settings:', err);
      }
    };

    fetchTenantDetails();
  }, []);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error('El logotipo no puede superar los 2MB.');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setLogoBase64(reader.result as string);
        toast.success('Logotipo cargado con éxito');
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleWorkingDay = (day: number) => {
    setWorkingDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day].sort()
    );
  };

  const handleNextStep = () => {
    if (step === 1 && !clinicName.trim()) {
      toast.error('Por favor, introduce el nombre de tu negocio.');
      return;
    }
    if (step === 2) {
      if ((workModality === 'clinic_only' || workModality === 'both') && !locationAddress.trim()) {
        toast.error('Por favor, indica la dirección de tu centro.');
        return;
      }
      if ((workModality === 'home_only' || workModality === 'both') && !operationsCenterAddress.trim()) {
        toast.error('Por favor, indica tu zona base para servicio a domicilio.');
        return;
      }
    }

    setIsTransitioning(true);
    setTimeout(() => {
      setStep(prev => Math.min(totalSteps, prev + 1));
      setIsTransitioning(false);
    }, 180);
  };

  const handlePrevStep = () => {
    setIsTransitioning(true);
    setTimeout(() => {
      setStep(prev => Math.max(1, prev - 1));
      setIsTransitioning(false);
    }, 180);
  };

  const handleCompleteSetup = async () => {
    if (!clinicName.trim()) {
      toast.error('Por favor, indica el nombre de tu negocio.');
      return;
    }

    setSubmitting(true);
    const toastId = toast.loading('Preparando tu espacio ProBookia...');

    try {
      const payload = {
        clinic_name: clinicName.trim(),
        logo_app_b64: logoBase64,
        industry: selectedSector,
        theme_palette: themePalette,
        accent_color_primary: accentColorPrimary,
        accent_color_secondary: accentColorSecondary,
        open_time: openTime,
        close_time: closeTime,
        lunch_start: hasLunchBreak ? lunchStart : null,
        lunch_end: hasLunchBreak ? lunchEnd : null,
        working_days: workingDays,
        load_demo_data: loadDemoData,
        allow_online_booking: allowOnlineBooking,
        work_modality: workModality,
        location_name: workModality !== 'home_only' ? clinicName.trim() : null,
        location_address: workModality !== 'home_only' ? locationAddress.trim() : null,
        location_phone: locationPhone.trim() || null,
        operations_center_address: workModality !== 'clinic_only' ? operationsCenterAddress.trim() : null,
        max_coverage_radius_km: workModality !== 'clinic_only' ? maxCoverageRadiusKm : null,
      };

      const res = await fetch(`${API_URL}/onboarding/setup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Error al guardar la configuración');
      }

      try {
        sessionStorage.setItem('probookia_just_onboarded', 'true');
      } catch {}

      toast.success('¡Listo! Bienvenido a tu nuevo panel.', { id: toastId });
      setTimeout(() => {
        router.replace('/dashboard/calendar');
      }, 900);
    } catch (err: any) {
      toast.error(err.message || 'Error al completar el alta inicial', { id: toastId });
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] py-8 md:py-12 px-4 md:px-8 font-sans relative overflow-hidden select-none selection:bg-[#d4af37]/20 flex items-center justify-center">
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-gradient-to-bl from-[#d4af37]/10 via-amber-200/5 to-transparent rounded-bl-[20rem] pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-gradient-to-tr from-stone-200/40 to-transparent rounded-tr-[20rem] pointer-events-none" />

      <div className="w-full max-w-3xl bg-white rounded-[2rem] p-6 sm:p-8 md:p-10 shadow-[0_20px_60px_rgba(28,25,23,0.04)] border border-stone-200/70 flex flex-col justify-between min-h-[600px] relative overflow-hidden transition-all duration-500 z-10">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-stone-950 via-[#d4af37] to-stone-950" />

        <OnboardingHeader step={step} totalSteps={totalSteps} planType={planType} />

        <div
          className={`flex-1 mb-8 transition-all duration-300 transform ${
            isTransitioning ? 'opacity-0 scale-[0.99] translate-y-1' : 'opacity-100 scale-100 translate-y-0'
          }`}
        >
          {step === 1 && (
            <StepIdentity
              clinicName={clinicName}
              setClinicName={setClinicName}
              selectedSector={selectedSector}
              setSelectedSector={setSelectedSector}
              logoBase64={logoBase64}
              setLogoBase64={setLogoBase64}
              handleLogoChange={handleLogoChange}
              themePalette={themePalette}
              setThemePalette={setThemePalette}
              accentColorPrimary={accentColorPrimary}
              setAccentColorPrimary={setAccentColorPrimary}
              accentColorSecondary={accentColorSecondary}
              setAccentColorSecondary={setAccentColorSecondary}
            />
          )}

          {step === 2 && (
            <StepOperationsAndSchedule
              workModality={workModality}
              setWorkModality={setWorkModality}
              locationAddress={locationAddress}
              setLocationAddress={setLocationAddress}
              locationPhone={locationPhone}
              setLocationPhone={setLocationPhone}
              operationsCenterAddress={operationsCenterAddress}
              setOperationsCenterAddress={setOperationsCenterAddress}
              maxCoverageRadiusKm={maxCoverageRadiusKm}
              setMaxCoverageRadiusKm={setMaxCoverageRadiusKm}
              allowOnlineBooking={allowOnlineBooking}
              setAllowOnlineBooking={setAllowOnlineBooking}
              workingDays={workingDays}
              toggleWorkingDay={toggleWorkingDay}
              openTime={openTime}
              setOpenTime={setOpenTime}
              closeTime={closeTime}
              setCloseTime={setCloseTime}
              hasLunchBreak={hasLunchBreak}
              setHasLunchBreak={setHasLunchBreak}
              lunchStart={lunchStart}
              setLunchStart={setLunchStart}
              lunchEnd={lunchEnd}
              setLunchEnd={setLunchEnd}
            />
          )}

          {step === 3 && (
            <StepProvisioning
              selectedSector={selectedSector}
              clinicName={clinicName}
              loadDemoData={loadDemoData}
              setLoadDemoData={setLoadDemoData}
            />
          )}
        </div>

        <OnboardingFooter
          step={step}
          totalSteps={totalSteps}
          submitting={submitting}
          handlePrevStep={handlePrevStep}
          handleNextStep={handleNextStep}
          handleCompleteSetup={handleCompleteSetup}
        />
      </div>
    </div>
  );
}
