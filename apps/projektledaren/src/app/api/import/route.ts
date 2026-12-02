import { excelAdapter } from '@/lib/excel';
import { importSnapshot } from '@/lib/store';
import { checkOrigin, serverError } from '@/lib/http';
export const runtime = 'nodejs';
const MAX_SIZE = 10 * 1024 * 1024;
export async function POST(request: Request) {
  const forbidden = checkOrigin(request);
  if (forbidden) return forbidden;
  if (Number(request.headers.get('content-length') || 0) > MAX_SIZE + 65536) return Response.json({ error: 'Filen får vara högst 10 MB.' }, { status: 413 });
  let form: FormData;
  try { form = await request.formData(); } catch { return Response.json({ error: 'Kunde inte läsa uppladdningen.' }, { status: 400 }); }
  const file = form.get('file');
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx') || file.name.startsWith('~$') || file.size === 0) return Response.json({ error: 'Välj en Excel-fil (.xlsx), inte Excels tillfälliga låsfil.' }, { status: 400 });
  if (file.size > MAX_SIZE) return Response.json({ error: 'Filen får vara högst 10 MB.' }, { status: 413 });
  const mode = form.get('mode');
  if (mode !== 'preview' && mode !== 'commit') return Response.json({ error: 'Ogiltigt importläge.' }, { status: 400 });
  const buffer = Buffer.from(await file.arrayBuffer());
  let parsed;
  try { parsed = await excelAdapter.parse(buffer); }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: 422 }); }
  if (mode === 'preview') return Response.json({ summary: parsed.summary });
  try { return Response.json({ ...await importSnapshot(parsed, file.name, buffer), summary: parsed.summary }); }
  catch (error) { return serverError(error); }
}
