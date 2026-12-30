/** The server's own message from an apiRequest error ('400: {"error":"..."}'). */
export function serverMessage(err: unknown, fallback: string) {
  const text = String((err as Error)?.message || '');
  try {
    const parsed = JSON.parse(text.slice(text.indexOf(':') + 1).trim());
    return String(parsed.error || parsed.message || fallback);
  } catch {
    return fallback;
  }
}
