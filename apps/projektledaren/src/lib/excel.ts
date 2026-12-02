import * as XLSX from 'xlsx';
import { isIncludedMainProject, workOrderKey } from './rules';
import type { ParsedSource, TimeSourceAdapter, WorkOrder } from './types';

const required = ['Main project', 'Main project (T)', 'Project', 'Project (T)', 'Work order', 'Work order (T)', 'Resource', 'Resource (T)', 'Item date', 'Hours'];
const value = (v: unknown) => String(v ?? '').trim();

function dateValue(v: unknown, date1904: boolean): string {
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v, { date1904 });
    if (d && d.y >= 1900 && d.y <= 2200) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const s = value(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s) return s;
  throw new Error('Datum måste vara ett Excel-datum eller ha formatet ÅÅÅÅ-MM-DD.');
}

export const excelAdapter: TimeSourceAdapter<Buffer> = {
  parse(buffer): ParsedSource {
    let book: XLSX.WorkBook;
    try { book = XLSX.read(buffer, { type: 'buffer', cellDates: false, sheetRows: 50002 }); }
    catch { throw new Error('Filen kunde inte läsas. Välj en giltig Excel-fil (.xlsx).'); }
    const candidates = book.SheetNames.filter(name => name !== 'Parameters');
    let rows: unknown[][] = [];
    let headerIndex = -1;
    for (const name of candidates) {
      const sheet = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, defval: '', blankrows: false });
      const index = sheet.slice(0, 20).findIndex(r => required.every(h => r.map(value).includes(h)));
      if (index !== -1) { rows = sheet; headerIndex = index; break; }
    }
    if (headerIndex < 0) throw new Error(`Hittar inte rapportens kolumner. Kräver bland annat Main project, Work order, Item date och Hours.`);
    if (rows.length > 50000) throw new Error('Rapporten är för stor. Exportera högst 49 998 tidrader åt gången.');
    const headers = rows[headerIndex].map(value);
    if (new Set(headers.filter(Boolean)).size !== headers.filter(Boolean).length) throw new Error('Rapporten innehåller dubbla kolumnrubriker.');
    const params = book.Sheets.Parameters ? Object.fromEntries(XLSX.utils.sheet_to_json<unknown[]>(book.Sheets.Parameters, { header: 1 }).map(r => [value(r[0]), value(r[1])])) : {};
    const client = params.client || 'default';
    const reportPeriod = params['Month mellan (>=)'] && params['Month mellan (<=)'] ? `${params['Month mellan (>=)']}–${params['Month mellan (<=)']}` : null;
    const orders = new Map<string, WorkOrder>();
    const excluded = new Map<string, { id: string; name: string; rows: number }>();
    const entries: ParsedSource['entries'] = [];
    let skippedSummaryRows = 0;
    let excludedRows = 0;
    const errors: string[] = [];
    for (let index = headerIndex + 1; index < rows.length; index++) {
      const r = Object.fromEntries(headers.map((h, i) => [h, rows[index][i]]));
      const mainId = value(r['Main project']);
      const mainName = value(r['Main project (T)']);
      const orderId = value(r['Work order']);
      // The UBW export ends with a grand total containing only Hours. Never count it as a time entry.
      if (!mainId && !orderId && !value(r.Resource) && !value(r['Item date']) && !mainName) {
        skippedSummaryRows++;
        continue;
      }
      if (!mainId || !mainName) { errors.push(`Rad ${index + 1}: huvudprojekt saknas.`); continue; }
      if (!isIncludedMainProject(mainName)) {
        const existing = excluded.get(mainId) || { id: mainId, name: mainName, rows: 0 };
        existing.rows++;
        excluded.set(mainId, existing);
        excludedRows++;
        continue;
      }
      try {
        const projectId = value(r.Project);
        if (!orderId || !projectId || !value(r.Resource)) throw new Error('Workorder, projekt eller resurs saknas.');
        if (r['Inv.unit'] && value(r['Inv.unit']) !== 'H') throw new Error('Endast tid med enheten H stöds.');
        const rawHours = r.Hours;
        const hours = typeof rawHours === 'number' ? rawHours : Number(value(rawHours).replace(',', '.'));
        if (value(rawHours) === '' || !Number.isFinite(hours) || Math.abs(hours) > 10000) throw new Error('Ogiltigt antal timmar.');
        const date = dateValue(r['Item date'], !!book.Workbook?.WBProps?.date1904);
        const key = workOrderKey(client, mainId, projectId, orderId);
        orders.set(key, { key, client, mainId, mainName, projectId, projectName: value(r['Project (T)']) || projectId, id: orderId, name: value(r['Work order (T)']) || orderId, estimate: null });
        entries.push({ workOrderKey: key, resourceId: value(r.Resource), resource: value(r['Resource (T)']) || value(r.Resource), date, hours, timecode: value(r.Timecode), activity: value(r['Activity (T)']) || value(r.Activity), text: value(r.Text) });
      } catch (error) { errors.push(`Rad ${index + 1}: ${(error as Error).message}`); }
    }
    if (errors.length) throw new Error(`${errors.length} fel i ASSA-underlaget. Ingen data har importerats. ${errors.slice(0, 4).join(' ')}`);
    if (!entries.length) throw new Error('Filen innehåller inga tidrader för huvudprojekt med ASSA i namnet. Tidigare data behålls.');
    const dates = entries.map(e => e.date).sort();
    return { source: 'excel', workOrders: [...orders.values()], entries, summary: {
      acceptedRows: entries.length, skippedSummaryRows, excludedRows, excludedProjects: [...excluded.values()],
      workOrders: orders.size, mainProjects: new Set([...orders.values()].map(w => w.mainId)).size,
      hours: Math.round(entries.reduce((s, e) => s + e.hours, 0) * 10000) / 10000,
      dateFrom: dates[0], dateTo: dates[dates.length - 1], reportPeriod,
    } };
  },
};
