import type {
  AuthMeResponse,
  HealthResponse,
  PresignUploadRequest,
  PresignUploadResponse,
} from "../../../../packages/shared-schemas/src";

const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

export function getApiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`API ${response.status}: ${text || response.statusText}`);
  }
  return (await response.json()) as T;
}

export async function checkApiHealth(): Promise<HealthResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/health`);
  return parseJsonOrThrow<HealthResponse>(response);
}

export async function fetchAuthMe(accessToken: string): Promise<AuthMeResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/me`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  return parseJsonOrThrow<AuthMeResponse>(response);
}

export async function requestPresignedUpload(
  accessToken: string,
  payload: PresignUploadRequest
): Promise<PresignUploadResponse> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/uploads/presign`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<PresignUploadResponse>(response);
}
