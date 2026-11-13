import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom"
import { toast } from "sonner"
import { Shell } from "@/components/layout/shell"
import { Toaster } from "@/components/ui/sonner"
import { PlanoRotaPage, PlanosRotaPage } from "@/pages/planejamento-rotas"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 },
  },
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (!mutation.options.onError) toast.error((error as Error).message)
    },
  }),
})

const router = createBrowserRouter([
  { path: "/", element: <Navigate to="/planejamento-rotas" replace /> },
  {
    element: <Shell />,
    children: [
      { path: "/planejamento-rotas", element: <PlanosRotaPage /> },
      { path: "/planejamento-rotas/:id", element: <PlanoRotaPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  )
}
