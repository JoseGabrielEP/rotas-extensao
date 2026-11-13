import { appConfig } from "@/config/app"

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
export type QueryValue = string | number | boolean | null | undefined | (string | number)[]
export type QueryParams = Record<string, QueryValue>

export class ApiError extends Error {
  status: number
  details: unknown

  constructor(status: number, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.details = details
  }
}

function buildUrl(path: string, params?: QueryParams) {
  const url = new URL(appConfig.apiUrl.replace(/\/$/, "") + path)
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "") continue
      if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)))
      else url.searchParams.set(key, String(value))
    }
  }
  return url
}

async function request<T>(
  method: HttpMethod,
  path: string,
  options: { params?: QueryParams; body?: unknown } = {}
): Promise<T> {
  let response: Response
  try {
    response = await fetch(buildUrl(path, options.params), {
      method,
      headers: { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
  } catch {
    throw new ApiError(0, `Não foi possível conectar à API em ${appConfig.apiUrl}. Ela está rodando?`)
  }

  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      (data && typeof data === "object" && "message" in data && String(data.message)) ||
      `Erro ${response.status}`
    throw new ApiError(response.status, message, data)
  }
  return data as T
}

export const http = {
  get: <T>(path: string, params?: QueryParams) => request<T>("GET", path, { params }),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, { body }),
  delete: <T = void>(path: string) => request<T>("DELETE", path),
}
