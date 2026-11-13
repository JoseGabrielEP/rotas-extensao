import { MapPinned } from "lucide-react"
import { Outlet } from "react-router-dom"

export function Shell() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b bg-background">
        <div className="mx-auto flex w-full max-w-[1400px] items-center gap-3 px-4 py-3 md:px-6">
          <MapPinned className="size-5 text-primary" />
          <div className="leading-tight">
            <p className="font-heading text-sm font-semibold">Planejamento de rotas</p>
            <p className="text-xs text-muted-foreground">Projeto de extensão · dados fictícios</p>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-[1400px] flex-1 space-y-6 p-4 md:p-6">
        <Outlet />
      </main>
      <footer className="border-t px-4 py-4 text-center text-xs text-muted-foreground md:px-6">
        Licença MIT · Mapa ©{" "}
        <a className="underline underline-offset-2" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          OpenStreetMap
        </a>{" "}
        contributors · Rotas e distâncias:{" "}
        <a className="underline underline-offset-2" href="https://openrouteservice.org/" target="_blank" rel="noreferrer">
          openrouteservice
        </a>
      </footer>
    </div>
  )
}
