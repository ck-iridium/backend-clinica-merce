"use client"

import React from "react";
import Link from "next/link";

interface BotonReservaProProps {
  texto?: string;
  onClick?: () => void;
  href?: string;
  className?: string;
  type?: "button" | "submit" | "reset";
  color?: string;
}

export default function BotonReservaPro({
  texto = "Reservar Cita",
  onClick,
  href,
  className = "",
  type = "button",
  color = "#d4af37",
}: BotonReservaProProps) {
  const isDefaultTheme = color === "#d4af37";
  const resolvedColor = isDefaultTheme ? "hsl(var(--primary))" : color;

  const style = {
    "--beam-color": resolvedColor,
    "--bg-btn": resolvedColor,
  } as React.CSSProperties;

  const baseClasses =
    `btn-border-beam inline-flex items-center justify-center px-7 py-3 rounded-[var(--radius-btn,0.75rem)] ` +
    `text-white text-sm sm:text-[15px] font-bold tracking-wide whitespace-nowrap ` +
    `active:scale-[0.98] select-none cursor-pointer ${className}`;

  if (href) {
    return (
      <Link href={href} style={style} className={baseClasses}>
        {texto}
      </Link>
    );
  }

  return (
    <button type={type} onClick={onClick} style={style} className={baseClasses}>
      {texto}
    </button>
  );
}
