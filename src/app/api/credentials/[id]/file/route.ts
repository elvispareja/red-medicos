import { NextRequest, NextResponse } from "next/server";
import { one, q } from "@/lib/db";

/* Documento legal de una credencial (imagen).
   MVP: la imagen viaja como data-URL base64 y se guarda en archivo_url
   (SQLite TEXT). Producción: subir a S3/Supabase Storage y
   guardar solo la URL firmada. Límite 2 MB.
   Subir un documento nuevo devuelve la credencial a 'pendiente'
   para que el revisor la vuelva a inspeccionar. */

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const dataUrl = typeof body.data_url === "string" ? body.data_url : "";

  if (!/^data:image\/(png|jpe?g|webp);base64,/.test(dataUrl))
    return NextResponse.json(
      { error: "Formato inválido: se espera una imagen PNG/JPG/WebP." },
      { status: 400 },
    );
  // ~3/4 del tamaño base64 = bytes reales
  if (dataUrl.length * 0.75 > MAX_BYTES)
    return NextResponse.json(
      { error: "La imagen supera el máximo de 2 MB." },
      { status: 413 },
    );

  const row = await one<{ id: string }>(
    `UPDATE credential_verifications
        SET archivo_url=$2, status_validacion='pendiente',
            nota_revision=NULL, revisado_por=NULL, revisado_at=NULL
      WHERE id=$1 RETURNING id, professional_id`,
    [id, dataUrl],
  );
  if (!row) return NextResponse.json({ error: "No existe" }, { status: 404 });

  return NextResponse.json({ ok: true });
}
