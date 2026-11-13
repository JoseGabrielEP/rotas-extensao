import { addWeeks, format, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { corDoDia, diasDaSemana, PontoCor } from "./shared"

/** Navegação por semana + seleção de um ou mais dias dela. */
export function SemanaSeletor({
  segunda,
  onSegunda,
  dias,
  onDias,
}: {
  segunda: Date
  /** Omitido = semana fixa (ex.: replanejar um plano existente). */
  onSegunda?: (d: Date) => void
  dias: string[]
  onDias: (dias: string[]) => void
}) {
  const semana = diasDaSemana(segunda)
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {onSegunda && (
          <Button type="button" variant="outline" size="icon-sm" aria-label="Semana anterior" onClick={() => onSegunda(addWeeks(segunda, -1))}>
            <ChevronLeft />
          </Button>
        )}
        <span className="text-sm font-medium">
          Semana de {format(segunda, "dd/MM")} a {format(parseISO(semana[6]), "dd/MM/yyyy")}
        </span>
        {onSegunda && (
          <Button type="button" variant="outline" size="icon-sm" aria-label="Próxima semana" onClick={() => onSegunda(addWeeks(segunda, 1))}>
            <ChevronRight />
          </Button>
        )}
      </div>
      <ToggleGroup type="multiple" variant="outline" value={dias} onValueChange={(v) => onDias([...v].sort())} className="flex-wrap justify-start">
        {semana.map((d) => (
          <ToggleGroupItem key={d} value={d} className="h-auto flex-col gap-0.5 px-3 py-1.5 data-[state=on]:border-primary data-[state=on]:bg-primary/15" aria-label={d}>
            <span className="flex items-center gap-1.5 text-xs capitalize">
              <PontoCor cor={corDoDia(d)} />
              {format(parseISO(d), "EEE", { locale: ptBR })}
            </span>
            <span className="text-sm font-semibold tabular-nums">{format(parseISO(d), "dd")}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
