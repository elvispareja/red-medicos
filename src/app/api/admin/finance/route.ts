import { NextResponse } from "next/server";
import { one, q } from "@/lib/db";

/* Finanzas: resumen de pagos y liquidaciones por profesional. */

export async function GET() {
  const resumen = await one<{
    gmv: number; comision: number; neto: number;
    tarjeta: number; efectivo: number; pagos: number;
  }>(
    `SELECT COALESCE(sum(monto),0) AS gmv,
            COALESCE(sum(comision),0) AS comision,
            COALESCE(sum(neto_profesional),0) AS neto,
            COALESCE(sum(monto) FILTER (WHERE metodo='tarjeta'),0) AS tarjeta,
            COALESCE(sum(monto) FILTER (WHERE metodo='efectivo'),0) AS efectivo,
            count(*) AS pagos
       FROM payments WHERE estado='pagado'`,
  );

  const pagos = await q(
    `SELECT pay.id, pay.metodo, pay.monto AS monto,
            pay.comision AS comision,
            pay.neto_profesional AS neto, pay.created_at,
            r.codigo, s.icono, s.nombre AS especialidad,
            pr.nombre AS profesional, u.nombre AS paciente
       FROM payments pay
       JOIN service_requests r ON r.id = pay.request_id
       JOIN specialties s ON s.id = r.specialty_id
       JOIN users u ON u.id = r.patient_id
       LEFT JOIN professionals pr ON pr.id = r.professional_id
      ORDER BY pay.created_at DESC LIMIT 50`,
  );

  const liquidaciones = await q(
    `SELECT pr.id, pr.nombre, s.icono,
            count(pay.id) AS pagos,
            COALESCE(sum(pay.neto_profesional),0) AS neto,
            COALESCE(sum(pay.neto_profesional) FILTER (WHERE pay.metodo='tarjeta'),0) AS por_transferir,
            COALESCE(sum(pay.comision) FILTER (WHERE pay.metodo='efectivo'),0) AS comision_por_cobrar
       FROM professionals pr
       JOIN specialties s ON s.id = pr.specialty_id
       JOIN service_requests r ON r.professional_id = pr.id
       JOIN payments pay ON pay.request_id = r.id AND pay.estado='pagado'
      GROUP BY pr.id, s.icono
      ORDER BY neto DESC`,
  );

  return NextResponse.json({ resumen, pagos, liquidaciones });
}
