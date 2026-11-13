import "leaflet/dist/leaflet.css"
import L from "leaflet"
import { useEffect, type ReactNode } from "react"
import { MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet"
import { appConfig } from "@/config/app"
import type { GeoPonto } from "@/lib/api/types"
import { cn } from "@/lib/utils"

/** Centro aproximado do Brasil, usado quando não há ponto de referência. */
export const CENTRO_BRASIL: GeoPonto = { lat: -15.78, lng: -47.93 }

/** Mapa Leaflet com tiles do OpenStreetMap (ou do provedor configurado em VITE_MAP_TILES_URL). */
export function MapaBase({
  centro,
  zoom = 11,
  className,
  children,
}: {
  centro: GeoPonto
  zoom?: number
  className?: string
  children?: ReactNode
}) {
  return (
    // `isolate` contém os z-index do Leaflet para não cobrir diálogos e menus.
    <div className={cn("isolate overflow-hidden rounded-lg border", className)}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={zoom} scrollWheelZoom className="size-full">
        <TileLayer url={appConfig.mapa.tilesUrl} attribution={appConfig.mapa.atribuicao} />
        {children}
      </MapContainer>
    </div>
  )
}

/** Marcador redondo com rótulo (número da parada, "F" da fábrica). */
export function iconeRotulo(rotulo: string, cor: string, opcoes: { tamanho?: number; apagado?: boolean } = {}) {
  const t = opcoes.tamanho ?? 26
  return L.divIcon({
    className: "",
    iconSize: [t, t],
    iconAnchor: [t / 2, t / 2],
    html: `<div style="width:${t}px;height:${t}px;background:${cor};opacity:${opcoes.apagado ? 0.4 : 1}" class="flex items-center justify-center rounded-full border-2 border-white text-[11px] font-semibold text-white shadow-md">${rotulo}</div>`,
  })
}

/** Enquadra os pontos quando `chave` muda. */
export function Enquadrar({ pontos, chave }: { pontos: GeoPonto[]; chave: string }) {
  const map = useMap()
  useEffect(() => {
    if (!pontos.length) return
    if (pontos.length === 1) map.setView([pontos[0].lat, pontos[0].lng], Math.max(map.getZoom(), 13))
    else map.fitBounds(L.latLngBounds(pontos.map((p) => [p.lat, p.lng] as [number, number])), { padding: [32, 32] })
    // Só reenquadra quando a chave muda (não a cada render com um array novo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, chave])
  return null
}

export function AoClicar({ onClick }: { onClick: (p: GeoPonto) => void }) {
  useMapEvents({ click: (e) => onClick({ lat: e.latlng.lat, lng: e.latlng.lng }) })
  return null
}

export const arredondarPonto = (p: GeoPonto): GeoPonto => ({ lat: Math.round(p.lat * 1e5) / 1e5, lng: Math.round(p.lng * 1e5) / 1e5 })
