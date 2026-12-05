export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function errorCode(error: unknown): string {
  return isRecord(error) && typeof error.code === 'string' ? error.code : '';
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isJavaMajor(value: unknown): boolean {
  return /^\d{2}$/.test(String(value)) && Number(value) >= 17;
}

export function isProjectName(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

/** Validate a configurable service base URL and return it without trailing slashes. */
export function httpsBase(base: string, label: string): string {
  const url = new URL(base);
  if (url.protocol !== 'https:') throw new Error(`${label} must use https.`);
  if (url.username || url.password) throw new Error(`${label} must not contain credentials.`);
  if (/[?#\s]/.test(base)) throw new Error(`${label} must not contain a query string, fragment, or whitespace.`);
  return base.replace(/\/+$/, '');
}

/** Add recovery instructions to transport failures without printing the request URL. */
export function transferFailure(error: unknown, service: string, recovery: string, signal: AbortSignal) {
  if (signal.aborted) return new Error(`${service} timed out. ${recovery}`);
  if (error instanceof TypeError || ['ECONNRESET', 'ETIMEDOUT', 'UND_ERR_SOCKET'].includes(errorCode(error))) {
    return new Error(`Network request to ${service} failed. ${recovery}`);
  }
  return error;
}

/** Fetch with manually followed redirects that must stay on HTTPS and never carry credentials. */
export async function secureFetch(request: typeof globalThis.fetch, input: string | URL, init: RequestInit = {}): Promise<Response> {
  let current = input;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const response = await request(current, { ...init, redirect: 'manual' });
    if (response.status < 300 || response.status >= 400) return response;
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (!location) throw new Error('Redirect without a Location header.');
    const next = new URL(location, current);
    if (next.protocol !== 'https:') throw new Error('Refusing to follow a redirect to a non-HTTPS URL.');
    if (next.username || next.password) throw new Error('Refusing to follow a redirect to a URL with credentials.');
    current = next;
  }
  throw new Error('Too many redirects.');
}

export async function readLimitedBody(response: Response, limit: number, service: string) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error(`${service} response exceeds the download limit.`);
  }
  if (!response.body) throw new Error(`${service} returned an empty response.`);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error(`${service} response exceeds the download limit.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
