"use client"

import React from 'react';
import { Sparkles, CheckCircle2, Globe, Bot, LifeBuoy } from 'lucide-react';

interface ServicePreview {
  name: string;
  duration: number;
  price: number;
  desc: string;
}

const SECTOR_PREVIEWS: Record<string, ServicePreview[]> = {
  "Clínica Dental y Odontología": [
    { name: "Revisión Odontológica & Diagnóstico Digital", duration: 30, price: 30.00, desc: "Examen clínico integral, revisión periodontal con cámara intraoral y plan de tratamiento." },
    { name: "Limpieza Dental por Ultrasonidos & Profilaxis", duration: 45, price: 55.00, desc: "Eliminación de sarro bacteriano, pulido coronario con pasta fluorada y asesoramiento." },
    { name: "Blanqueamiento Dental LED en Clínica", duration: 60, price: 180.00, desc: "Aclarado de hasta 4 tonos con gel fotoactivado para devolver el brillo natural." },
  ],
  "Medicina Estética": [
    { name: "Valoración Médica Inicial & Diagnóstico", duration: 45, price: 60.00, desc: "Evaluación clínica exhaustiva y diseño de un plan de tratamiento individualizado." },
    { name: "Tratamiento Facial Médico de Precisión", duration: 40, price: 120.00, desc: "Protocolo médico regenerativo para restaurar densidad y luminosidad." },
    { name: "Toxina Botulínica & Microinyecciones", duration: 30, price: 150.00, desc: "Atenuación elegante de arrugas y líneas de expresión con técnica micro-invasiva." }
  ],
  "Estética y Bienestar": [
    { name: "Higiene Facial Profunda Signature & Glow", duration: 60, price: 65.00, desc: "Limpieza celular, exfoliación ultrasónica y velo de ácido hialurónico puro." },
    { name: "Masaje Sensorial Holístico con Aceites", duration: 55, price: 70.00, desc: "Terapia corporal envolvente con maniobras rítmicas y botánicos templados." },
    { name: "Tratamiento Corporal Reafirmante & Drenante", duration: 50, price: 80.00, desc: "Estimulación tisular y remodelación localizada para tonificar la piel." }
  ],
  "Clínicas de Salud": [
    { name: "Valoración Médica & Diagnóstico Integral", duration: 45, price: 60.00, desc: "Revisión clínica completa y prescripción de protocolo especializado." },
    { name: "Sesión de Fisioterapia y Terapia Manual", duration: 50, price: 55.00, desc: "Tratamiento de dolencias musculares y articulares con biomecánica avanzada." },
    { name: "Consulta de Nutrición Clínica y Bioimpedancia", duration: 45, price: 50.00, desc: "Estudio corporal completo y pauta alimentaria estratégica personalizada." }
  ],
  "Salones y Barberías": [
    { name: "Corte de Cabello Signature & Asesoramiento", duration: 35, price: 28.00, desc: "Corte adaptado a fisonomía craneal, lavado con masaje y styling." },
    { name: "Ritual de Afeitado Tradicional a Navaja", duration: 30, price: 24.00, desc: "Afeitado clásico con toalla caliente aromática y bálsamo hidratante." },
    { name: "Tratamiento de Hidratación Capilar Profunda", duration: 40, price: 35.00, desc: "Nutrición con mascarilla reconstructora y secador profesional." }
  ],
  "Veterinaria y Cuidados": [
    { name: "Chequeo Clínico Integral & Medicina Preventiva", duration: 30, price: 38.00, desc: "Exploración física completa sin estrés con informe de salud para el tutor." },
    { name: "Plan de Vacunación & Desparasitación Anual", duration: 25, price: 45.00, desc: "Inmunizaciones esenciales y antiparasitario adaptado a su edad y peso." },
    { name: "Revisión Dental Preventiva y Salud Bucal", duration: 30, price: 35.00, desc: "Diagnóstico de sarro y encías para prevenir patologías periodontales." }
  ],
  "Automoción y Mecánica": [
    { name: "Tratamiento Detailing & Protección Cerámica", duration: 90, price: 140.00, desc: "Descontaminado de pintura, pulido fino y sellador cerámico de larga duración." },
    { name: "Diagnosis Electrónica Computarizada", duration: 40, price: 45.00, desc: "Escaneo de centralitas y detección precoz de anomalías con máquina oficial." },
    { name: "Revisión Preventiva Oficial & Puesta a Punto", duration: 60, price: 85.00, desc: "Inspección de 40 puntos críticos: frenos, suspensión, fluidos y niveles." }
  ],
  "Servicios a Domicilio": [
    { name: "Diagnóstico Técnico & Reparación Especializada", duration: 60, price: 60.00, desc: "Visita diagnóstica en tu vivienda y presupuesto in situ de resolución." },
    { name: "Mantenimiento Preventivo de Instalaciones", duration: 50, price: 55.00, desc: "Revisión completa de rendimiento energético y limpieza técnica preventiva." },
    { name: "Instalación Certificada de Equipamiento", duration: 75, price: 85.00, desc: "Montaje profesional con pruebas de carga y garantía de servicio por escrito." }
  ],
  "Consultoría y Asesoría": [
    { name: "Sesión Estratégica de Diagnóstico & Auditoría", duration: 50, price: 90.00, desc: "Análisis exhaustivo del estado actual y hoja de ruta de prioridades de negocio." },
    { name: "Consultoría de Planificación Fiscal y Patrimonial", duration: 60, price: 120.00, desc: "Estructuración tributaria eficiente para optimizar cargas impositivas." },
    { name: "Asesoramiento Legal Corporativo y Contractual", duration: 45, price: 95.00, desc: "Revisión preventiva de contratos comerciales y blindaje legal societario." }
  ],
  "General / Otros Servicios": [
    { name: "Consulta Inicial & Conceptualización Personalizada", duration: 35, price: 40.00, desc: "Puesta en común, definición de objetivos y propuesta adaptada a tus necesidades." },
    { name: "Sesión Especializada Signature", duration: 60, price: 75.00, desc: "Servicio insignia con dedicación exclusiva y aplicación de protocolos de autor." },
    { name: "Protocolo de Acabado y Perfeccionamiento", duration: 45, price: 55.00, desc: "Detalle meticuloso y tratamiento final para una durabilidad impecable." }
  ]
};

interface StepProvisioningProps {
  selectedSector: string;
  clinicName?: string;
  loadDemoData: boolean;
  setLoadDemoData: (val: boolean) => void;
}

export const StepProvisioning: React.FC<StepProvisioningProps> = ({
  selectedSector,
  clinicName = '',
  loadDemoData,
  setLoadDemoData
}) => {
  const isDentalName = clinicName && /dentist|dental|odontolog|dientes/i.test(clinicName);
  let resolvedSector = selectedSector;
  if (isDentalName && (selectedSector === 'Clínicas de Salud' || selectedSector === 'General / Otros Servicios')) {
    resolvedSector = "Clínica Dental y Odontología";
  }

  const previews = SECTOR_PREVIEWS[resolvedSector] || SECTOR_PREVIEWS[selectedSector] || SECTOR_PREVIEWS["Estética y Bienestar"];
  const displaySectorName = resolvedSector || selectedSector;

  return (
    <div className="space-y-5 animate-in fade-in duration-500 font-sans">
      {/* Selector de catálogo inicial */}
      <label
        htmlFor="demo-data"
        className={`p-5 rounded-2xl border transition-all duration-300 flex items-start gap-4 cursor-pointer ${
          loadDemoData
            ? 'bg-[#FAF9F5] border-[#FF6B00] shadow-sm'
            : 'bg-stone-50/50 border-stone-200'
        }`}
      >
        <input
          type="checkbox"
          id="demo-data"
          checked={loadDemoData}
          onChange={(e) => setLoadDemoData(e.target.checked)}
          className="mt-1 h-5 w-5 border-stone-300 rounded accent-[#FF6B00] focus:ring-[#FF6B00] cursor-pointer shrink-0"
        />
        <div>
          <span className="font-bold text-stone-900 text-sm block mb-1">
            Prepara mi catálogo inicial de {displaySectorName}
          </span>
          <p className="text-xs text-stone-500 leading-relaxed">
            Cargaremos servicios de ejemplo con fotografías reales y precios editables para que no partas de una pantalla en blanco.
          </p>
        </div>
      </label>

      {/* Vista previa de los servicios */}
      {loadDemoData && (
        <div className="p-4 rounded-2xl bg-stone-50/70 border border-stone-200/60 space-y-2.5">
          <div className="flex items-center gap-2 text-stone-700 font-bold text-[11px] uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5 text-[#FF6B00]" />
            <span>Ejemplos que podrás editar o borrar luego</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {previews.map((srv, idx) => (
              <div key={idx} className="p-3 bg-white rounded-xl border border-stone-200/70 space-y-1">
                <p className="font-bold text-stone-900 text-xs line-clamp-1">{srv.name}</p>
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#FF6B00]">
                  <span>{srv.duration} min</span>
                  <span>•</span>
                  <span>{srv.price}€</span>
                </div>
                <p className="text-[10.5px] text-stone-400 line-clamp-2">{srv.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Qué incluye tu panel desde el primer segundo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-white border border-stone-200/70 flex items-start gap-2.5">
          <Globe className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-stone-900">Tu Web Pública</p>
            <p className="text-[11px] text-stone-500">Lista y editable con diseño visual en el CMS.</p>
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white border border-stone-200/70 flex items-start gap-2.5">
          <Bot className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-stone-900">Co-Piloto AI</p>
            <p className="text-[11px] text-stone-500">Pídele cambios por voz o texto cuando quieras.</p>
          </div>
        </div>
        <div className="p-3.5 rounded-2xl bg-white border border-stone-200/70 flex items-start gap-2.5">
          <LifeBuoy className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-stone-900">Mesa de Ayuda</p>
            <p className="text-[11px] text-stone-500">Soporte directo y buzón de sugerencias.</p>
          </div>
        </div>
      </div>

      <p className="text-[11px] text-stone-400 text-center flex items-center justify-center gap-1.5">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
        Podrás añadir tu equipo, cabinas o más sedes cómodamente desde tu panel en cualquier momento.
      </p>
    </div>
  );
};
