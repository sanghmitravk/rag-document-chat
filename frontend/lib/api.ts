export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  const payload = (await response.json().catch(() => ({}))) as {
    data?: T;
    error?: { message?: string; code?: string; details?: unknown };
  };
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload.error?.message ?? "Request failed",
      payload.error?.code,
      payload.error?.details,
    );
  }
  return payload.data as T;
}

export function uploadFile(path: string, file: File, onProgress?: (percent: number) => void) {
  return new Promise<unknown>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", path);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      const payload = JSON.parse(xhr.responseText || "{}") as {
        data?: unknown;
        error?: { message?: string; code?: string };
      };
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload.data);
      else reject(new ApiError(xhr.status, payload.error?.message ?? "Upload failed", payload.error?.code));
    };
    xhr.onerror = () => reject(new ApiError(0, "Network error while uploading."));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
