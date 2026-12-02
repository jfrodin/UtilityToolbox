import { saveEstimate } from '@/lib/store';
import { checkOrigin, serverError } from '@/lib/http';
export const runtime = 'nodejs';
export async function PATCH(request: Request) {
  const forbidden = checkOrigin(request);
  if (forbidden) return forbidden;
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'Ogiltig begäran.' }, { status: 400 }); }
  if (!body || typeof body.key !== 'string' || body.key.length > 1000 || !(body.hours === null || (typeof body.hours === 'number' && Number.isFinite(body.hours) && body.hours >= 0 && body.hours <= 100000000))) return Response.json({ error: 'Estimat måste vara ett positivt antal timmar, noll eller tomt.' }, { status: 400 });
  try { await saveEstimate(body.key, body.hours); return Response.json({ ok: true }); }
  catch (error) { return serverError(error); }
}
