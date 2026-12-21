export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { 'Content-Type': 'application/json' };

  if (options.headers) {
    Object.assign(headers, options.headers as Record<string, string>);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch {
    throw new ApiError(
      'We could not reach the family server. Please check your internet connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => ({}))
    : null;

  if (!response.ok) {
    const friendly =
      (data && typeof data.error === 'string' && data.error) ||
      (response.status >= 500
        ? 'The family server did not respond. Please make sure the Roots & Branches backend server is running and try again.'
        : 'We could not save or load your details right now. Please try again.');
    throw new ApiError(friendly, response.status, data?.code);
  }

  return data as T;
}
