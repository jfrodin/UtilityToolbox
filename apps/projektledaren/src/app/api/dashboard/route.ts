import { dashboard } from '@/lib/store';
import { serverError } from '@/lib/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { return Response.json(await dashboard(), { headers: { 'Cache-Control': 'no-store' } }); }
  catch (error) { return serverError(error); }
}
