export function checkOrigin(request: Request): Response | null {
  const origin = request.headers.get('origin');
  const url = new URL(request.url);
  // Next can expose its bind address (0.0.0.0) in request.url during local development.
  // The browser's actual Host header identifies the visited origin.
  const expected = process.env.APP_ORIGIN || `${url.protocol}//${request.headers.get('host') || url.host}`;
  if (origin && origin !== expected) return Response.json({ error: 'Begäran kommer från en annan webbplats.' }, { status: 403 });
  return null;
}
export function serverError(error: unknown): Response {
  console.error('Server operation failed:', error instanceof Error ? error.message : 'Unknown error');
  return Response.json({ error: 'Kunde inte nå databasen eller spara ändringen. Försök igen och kontrollera servern om felet kvarstår.' }, { status: 500 });
}
