import { sessionToken } from "./session";

const API_BASE = "/api/v1";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "x-demo-session": sessionToken(),
      ...(typeof window !== "undefined" &&
      /^\/(client-portal|booking)\//.test(window.location.pathname)
        ? { "x-demo-public": "true" }
        : {}),
      ...options?.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401 && typeof window !== "undefined")
    window.dispatchEvent(new Event("ari-session-expired"));
  if (!response.ok)
    throw new ApiError(
      body.message ?? "Request failed. Please try again.",
      response.status,
    );
  return body as T;
}
