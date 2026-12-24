export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/v1' + path, {
      method,
      credentials: 'include',
      cache: 'no-store',
      signal: signal ?? AbortSignal.timeout(12000),
      headers: {
        ...(!['GET', 'HEAD'].includes(method) ? { 'X-Cab-Request': '1' } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Connection unavailable. Check your connection and retry.');
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === 'object' && data !== null && 'error' in data
        ? String(data.error)
        : 'Request could not be completed';
    throw new ApiError(
      response.status,
      response.status === 500 ? 'Mileway service is unavailable. Please retry.' : message,
    );
  }
  if (data === null) throw new ApiError(502, 'The service returned an invalid response.');
  return data as T;
}
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please retry.';
export const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(paise / 100);
export const statusName = (status: string) =>
  ({
    pending: 'Awaiting operator confirmation',
    accepted: 'Finding your driver',
    assigned: 'Driver assigned',
    driver_accepted: 'Driver on the way',
    arrived: 'Driver arrived',
    in_progress: 'Ride in progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    expired: 'Expired',
    rejected: 'Declined',
  })[status] ?? status;
