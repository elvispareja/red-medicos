"use client";

/* ============================================================================
   Componentes de mapa (Leaflet + OpenStreetMap, sin API key).
   Leaflet toca `window` al importarse, así que se carga dinámicamente
   dentro de useEffect (nunca en SSR).

   - RadarMap  : home del paciente — profesionales cercanos en modo anónimo
   - PickMap   : "elige el punto de encuentro" — pin fijo al centro, el mapa
                 se arrastra debajo (patrón DiDi)
   - TrackMap  : seguimiento del servicio — casa + profesional + trayecto
   - TrailMap  : rastro histórico — polilínea de dónde estuvo el profesional
   ========================================================================== */

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

type LeafletNS = typeof import("leaflet");
type LMap = import("leaflet").Map;
type LMarker = import("leaflet").Marker;
type LPolyline = import("leaflet").Polyline;

const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = "© OpenStreetMap";

function emojiIcon(L: LeafletNS, emoji: string, size = 26) {
  return L.divIcon({
    html: `<div style="font-size:${size}px;line-height:1;filter:drop-shadow(0 1px 1px rgba(0,0,0,.3))">${emoji}</div>`,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
}
function pulseIcon(L: LeafletNS) {
  return L.divIcon({
    html: '<div class="rm-pulse"></div>',
    className: "",
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

/* ------------------------------------------------------------- RadarMap -- */
export function RadarMap({
  lat, lng, pros, className = "h-44",
}: {
  lat: number; lng: number;
  pros: { lat: number; lng: number; icono: string }[];
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const layerRef = useRef<LMarker[]>([]);
  const LRef = useRef<LeafletNS | null>(null);

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !el.current || mapRef.current) return;
      LRef.current = L;
      const m = L.map(el.current, {
        zoomControl: false, dragging: false, scrollWheelZoom: false,
        doubleClickZoom: false, touchZoom: false, attributionControl: true,
      }).setView([lat, lng], 14);
      L.tileLayer(TILES, { attribution: ATTR }).addTo(m);
      L.marker([lat, lng], { icon: pulseIcon(L), interactive: false }).addTo(m);
      mapRef.current = m;
    })();
    return () => { disposed = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // pintar/repintar profesionales cercanos
  useEffect(() => {
    const m = mapRef.current, L = LRef.current;
    if (!m || !L) return;
    layerRef.current.forEach((mk) => mk.remove());
    layerRef.current = pros.map((p) =>
      L.marker([p.lat, p.lng], { icon: emojiIcon(L, p.icono, 22), interactive: false }).addTo(m),
    );
  }, [pros]);

  return <div ref={el} className={`rm-map-wrap w-full rounded-2xl ${className}`} />;
}

/* -------------------------------------------------------------- TrailMap -- */
function fmtHora(iso: string) {
  return new Date(iso.replace(" ", "T") + "Z").toLocaleString("es-EC", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

export function TrailMap({
  points, className = "h-64",
}: {
  points: { lat: number; lng: number; created_at: string }[];
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const layerRef = useRef<{ line: LPolyline | null; markers: LMarker[] }>({ line: null, markers: [] });

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !el.current || mapRef.current) return;
      const m = L.map(el.current, { zoomControl: true }).setView(
        points[0] ? [points[0].lat, points[0].lng] : [-0.1807, -78.4678],
        14,
      );
      L.tileLayer(TILES, { attribution: ATTR }).addTo(m);
      mapRef.current = m;

      if (points.length) {
        const latlngs = points.map((p) => [p.lat, p.lng] as [number, number]);
        layerRef.current.line = L.polyline(latlngs, { color: "#4f46e5", weight: 4, opacity: 0.75 }).addTo(m);

        // puntos intermedios: círculo pequeño con hora exacta al tocar
        const intermedios = points.slice(1, -1).map((p, i) =>
          L.circleMarker([p.lat, p.lng], { radius: 5, color: "#4f46e5", fillColor: "#fff", fillOpacity: 1, weight: 2 })
            .bindPopup(`🕓 ${fmtHora(p.created_at)}`)
            .addTo(m),
        );
        const inicio = L.marker(latlngs[0], { icon: emojiIcon(L, "🟢", 22) })
          .bindPopup(`Inicio · ${fmtHora(points[0].created_at)}`)
          .addTo(m);
        const fin = L.marker(latlngs[latlngs.length - 1], { icon: emojiIcon(L, "🔴", 22) })
          .bindPopup(`Último · ${fmtHora(points[points.length - 1].created_at)}`)
          .addTo(m);
        layerRef.current.markers = [inicio, fin, ...(intermedios as unknown as LMarker[])];
        m.fitBounds(L.latLngBounds(latlngs).pad(0.2));
      }
    })();
    return () => { disposed = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  return <div ref={el} className={`rm-map-wrap w-full rounded-2xl ${className}`} />;
}

/* -------------------------------------------------------------- PickMap -- */
export function PickMap({
  lat, lng, onMove, className = "h-64",
}: {
  lat: number; lng: number;
  onMove: (lat: number, lng: number) => void;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const cb = useRef(onMove);
  cb.current = onMove;
  const last = useRef({ lat, lng });

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !el.current || mapRef.current) return;
      const m = L.map(el.current, { zoomControl: true }).setView([lat, lng], 16);
      L.tileLayer(TILES, { attribution: ATTR }).addTo(m);
      m.on("moveend", () => {
        const c = m.getCenter();
        last.current = { lat: c.lat, lng: c.lng };
        cb.current(c.lat, c.lng);
      });
      mapRef.current = m;
    })();
    return () => { disposed = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // si el padre cambia las coords (ej. botón "mi ubicación"), volar allí
  useEffect(() => {
    const m = mapRef.current;
    if (!m) return;
    const d = Math.abs(last.current.lat - lat) + Math.abs(last.current.lng - lng);
    if (d > 0.0002) m.flyTo([lat, lng], 16, { duration: 0.8 });
  }, [lat, lng]);

  return (
    <div className={`rm-map-wrap w-full rounded-2xl overflow-hidden ${className}`}>
      <div ref={el} className="h-full w-full" />
      <div className="rm-center-pin">📍</div>
    </div>
  );
}

/* ------------------------------------------------------------- TrackMap -- */
export function TrackMap({
  home, pro, className = "h-56",
}: {
  home: { lat: number; lng: number };
  pro: { lat: number; lng: number } | null;
  className?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const LRef = useRef<LeafletNS | null>(null);
  const proMk = useRef<LMarker | null>(null);
  const line = useRef<LPolyline | null>(null);
  const fitted = useRef(false);

  useEffect(() => {
    let disposed = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (disposed || !el.current || mapRef.current) return;
      LRef.current = L;
      const m = L.map(el.current, { zoomControl: false }).setView([home.lat, home.lng], 15);
      L.tileLayer(TILES, { attribution: ATTR }).addTo(m);
      L.marker([home.lat, home.lng], { icon: emojiIcon(L, "🏠", 28), interactive: false }).addTo(m);
      mapRef.current = m;
    })();
    return () => { disposed = true; mapRef.current?.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // posición del profesional (se actualiza con cada polling)
  useEffect(() => {
    const m = mapRef.current, L = LRef.current;
    if (!m || !L) return;
    if (!pro) {
      proMk.current?.remove(); proMk.current = null;
      line.current?.remove(); line.current = null;
      return;
    }
    if (!proMk.current) {
      proMk.current = L.marker([pro.lat, pro.lng], { icon: emojiIcon(L, "🧑‍⚕️", 28), interactive: false }).addTo(m);
    } else {
      proMk.current.setLatLng([pro.lat, pro.lng]);
    }
    if (!line.current) {
      line.current = L.polyline(
        [[pro.lat, pro.lng], [home.lat, home.lng]],
        { color: "#4f46e5", weight: 4, opacity: 0.7, dashArray: "8 10" },
      ).addTo(m);
    } else {
      line.current.setLatLngs([[pro.lat, pro.lng], [home.lat, home.lng]]);
    }
    if (!fitted.current) {
      m.fitBounds(
        L.latLngBounds([pro.lat, pro.lng], [home.lat, home.lng]).pad(0.25),
      );
      fitted.current = true;
    }
  }, [pro, home.lat, home.lng]);

  return <div ref={el} className={`rm-map-wrap w-full rounded-2xl ${className}`} />;
}
