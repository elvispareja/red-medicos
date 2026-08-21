/**
 * Bandas de Precios Protegidas — el corazón anti "guerra de precios".
 *
 * Reglas (PRD §2.B):
 *  - Tarifa recomendada = tarifa_base de la especialidad (+ recargo si es urgente).
 *  - El paciente puede proponer un valor, pero NUNCA por debajo del
 *    PISO = 85% de la recomendada (y jamás bajo la tarifa_minima absoluta).
 *  - Techo = 130% de la recomendada (evita abusos al alza en urgencias).
 *  - Las contraofertas de profesionales viven dentro de la misma banda.
 */

export const FACTOR_PISO = 0.85;
export const FACTOR_TECHO = 1.3;
export const COMISION_PLATAFORMA = 0.18; // 18% — parámetro de negocio del MVP

export interface SpecialtyTariff {
  tarifa_base: number;
  tarifa_minima: number;
  recargo_urgencia: number;
}

export interface PriceBand {
  recomendada: number;
  piso: number;
  techo: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeBand(
  t: SpecialtyTariff,
  tipo: "urgente" | "programado",
): PriceBand {
  const recomendada = r2(
    tipo === "urgente" ? t.tarifa_base * t.recargo_urgencia : t.tarifa_base,
  );
  const piso = r2(Math.max(recomendada * FACTOR_PISO, t.tarifa_minima));
  const techo = r2(recomendada * FACTOR_TECHO);
  return { recomendada, piso, techo };
}

/** Valida la oferta del paciente contra la banda. Devuelve error legible o null. */
export function validateOffer(band: PriceBand, monto: number): string | null {
  if (!Number.isFinite(monto)) return "Monto inválido.";
  if (monto < band.piso)
    return `Para proteger la calidad del servicio, la oferta mínima es $${band.piso.toFixed(2)} (85% de la tarifa recomendada).`;
  if (monto > band.techo)
    return `La oferta máxima permitida es $${band.techo.toFixed(2)}.`;
  return null;
}

/** Valida la contraoferta de un profesional (misma banda del PRD). */
export function validateCounterOffer(
  band: PriceBand,
  monto: number,
): string | null {
  return validateOffer(band, monto);
}

export function splitComision(tarifaFinal: number) {
  const comision = r2(tarifaFinal * COMISION_PLATAFORMA);
  return { comision, neto_profesional: r2(tarifaFinal - comision) };
}
