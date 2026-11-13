import { Fragment } from "react"
import { CircleMarker, Marker, Polyline, Tooltip } from "react-leaflet"
import { Enquadrar, iconeRotulo, MapaBase } from "@/components/common/mapa"
import type { GeoPonto, PlanoRota } from "@/lib/api/types"
import { COR_FABRICA, COR_NAO_ATRIBUIDO, corDoDia, MOTIVO } from "./shared"

const ICONE_FABRICA = iconeRotulo("F", COR_FABRICA, { tamanho: 30 })

/**
 * Rotas da semana: uma cor por dia, paradas numeradas na ordem de visita, fábrica em destaque
 * e clientes não atribuídos em cinza. Sem trajeto do serviço de mapas, liga as paradas em linha reta.
 */
export function MapaRota({
  plano,
  diaAtivo,
  onCliente,
  className,
}: {
  plano: PlanoRota
  diaAtivo: string | null
  onCliente: (clienteId: string) => void
  className?: string
}) {
  const { fabrica: f, destinoFinal } = plano.parametros.config
  const fabrica: GeoPonto = { lat: f.lat!, lng: f.lng! }
  const local = new Map(plano.candidatos.filter((c) => c.localizacao).map((c) => [c.clienteId, c.localizacao!]))
  const pontosRotas = plano.dias.flatMap((d) => d.paradas.map((p) => local.get(p.clienteId)).filter((p): p is GeoPonto => !!p))
  const naoAtribuidos = plano.naoAtribuidos.filter((n) => local.has(n.clienteId))

  return (
    <MapaBase centro={fabrica} zoom={9} className={className}>
      <Enquadrar pontos={[fabrica, ...pontosRotas]} chave={`${plano.id}:${plano.diasSelecionados.join()}`} />

      {naoAtribuidos.map((n) => (
        <CircleMarker
          key={n.clienteId}
          center={[local.get(n.clienteId)!.lat, local.get(n.clienteId)!.lng]}
          radius={5}
          pathOptions={{ color: COR_NAO_ATRIBUIDO, fillColor: COR_NAO_ATRIBUIDO, fillOpacity: 0.6, weight: 1 }}
          eventHandlers={{ click: () => onCliente(n.clienteId) }}
        >
          <Tooltip>
            {n.clienteNome} · não atribuído ({MOTIVO[n.motivo].toLowerCase()})
          </Tooltip>
        </CircleMarker>
      ))}

      {plano.dias.map((d) => {
        if (!d.paradas.length) return null
        const cor = corDoDia(d.data)
        const ativo = !diaAtivo || diaAtivo === d.data
        const paradas = d.paradas.map((p) => local.get(p.clienteId)).filter((p): p is GeoPonto => !!p)
        const linha: [number, number][] =
          d.geometria ?? [fabrica, ...paradas, ...(destinoFinal === "fabrica" ? [fabrica] : [])].map((p) => [p.lat, p.lng])
        return (
          <Fragment key={d.data}>
            <Polyline
              positions={linha}
              pathOptions={{ color: cor, weight: ativo ? 5 : 3, opacity: ativo ? 0.85 : 0.25, dashArray: d.geometria ? undefined : "6 6" }}
            />
            {d.paradas.map((p) => {
              const pos = local.get(p.clienteId)
              if (!pos) return null
              return (
                <Marker
                  key={p.clienteId}
                  position={[pos.lat, pos.lng]}
                  icon={iconeRotulo(String(p.ordem), cor, { apagado: !ativo })}
                  zIndexOffset={ativo ? 500 : 0}
                  eventHandlers={{ click: () => onCliente(p.clienteId) }}
                >
                  <Tooltip>
                    {p.ordem}. {p.clienteNome}
                    {p.chegadaEst && ` · chegada ~${p.chegadaEst}`}
                  </Tooltip>
                </Marker>
              )
            })}
          </Fragment>
        )
      })}

      <Marker position={[fabrica.lat, fabrica.lng]} icon={ICONE_FABRICA} zIndexOffset={1000}>
        <Tooltip>{f.nome || "Fábrica"}</Tooltip>
      </Marker>
    </MapaBase>
  )
}
