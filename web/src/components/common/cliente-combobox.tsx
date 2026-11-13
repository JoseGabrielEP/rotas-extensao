import { useQuery } from "@tanstack/react-query"
import { Check, ChevronsUpDown, Loader2 } from "lucide-react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useDebounce } from "@/hooks/use-debounce"
import { clientesApi } from "@/lib/api/services"
import type { Cliente } from "@/lib/api/types"
import { cn } from "@/lib/utils"

function useRemoteSearch<T>(key: string, fetcher: (search: string) => Promise<T[]>, enabled: boolean) {
  const [search, setSearch] = useState("")
  const debounced = useDebounce(search)
  const query = useQuery({ queryKey: [key, "busca", debounced], queryFn: () => fetcher(debounced), enabled })
  return { search, setSearch, ...query }
}

export function ClienteCombobox({
  value,
  label,
  onChange,
  placeholder = "Buscar cliente por nome ou cidade",
  className,
}: {
  value: string | null
  label?: string | null
  onChange: (cliente: Cliente | null) => void
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const { search, setSearch, data, isFetching } = useRemoteSearch(
    "clientes",
    (s) => clientesApi.list({ search: s, pageSize: 20 }).then((r) => r.items),
    open
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className={cn("w-full justify-between font-normal", className)}>
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value ? label : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-80 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput value={search} onValueChange={setSearch} placeholder="Digite para buscar..." />
          <CommandList>
            {isFetching && (
              <div className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Buscando...
              </div>
            )}
            <CommandEmpty>Nenhum cliente encontrado.</CommandEmpty>
            <CommandGroup>
              {data?.map((c) => (
                <CommandItem
                  key={c.id}
                  value={c.id}
                  onSelect={() => {
                    onChange(c)
                    setOpen(false)
                  }}
                >
                  <Check className={cn("size-4", value === c.id ? "opacity-100" : "opacity-0")} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{c.nomeFantasia || c.razaoSocial}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.endereco.cidade}/{c.endereco.uf}
                      {!c.localizacao && " · sem localização"}
                    </p>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
