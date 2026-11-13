export const appConfig = {
  name: "Planejamento de rotas",
  apiUrl: (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3000/api",
  /** Tiles do mapa. O padrão (OpenStreetMap) serve para baixo volume; para mais uso, escolha outro provedor. */
  mapa: {
    tilesUrl: (import.meta.env.VITE_MAP_TILES_URL as string | undefined) ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    atribuicao:
      (import.meta.env.VITE_MAP_TILES_ATTRIBUTION as string | undefined) ??
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Rotas: <a href="https://openrouteservice.org/">openrouteservice</a>',
  },
}
