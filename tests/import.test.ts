import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { excelAdapter } from '../src/lib/excel';
import { budgetStatus, isIncludedMainProject } from '../src/lib/rules';
import { weeklyHours } from '../src/lib/metrics';
import { dashboard, importSnapshot, saveEstimate } from '../src/lib/store';
import { closeDatabase } from '../src/lib/db';
import { checkOrigin } from '../src/lib/http';

const headers = ['Main project', 'Main project (T)', 'Project', 'Project (T)', 'Work order', 'Work order (T)', 'Resource', 'Resource (T)', 'Item date', 'Hours'];
const row = ['101', 'ASSA Test', '102', 'Leverans', '102-1', 'Utveckling', 'AA', 'Anna', 46266, 4];
function workbook(rows: unknown[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([headers, ...rows]), 'Timesheets');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
const fixture = path.resolve('exempel/Timesheets approved per project (T2) (3).xlsx');

test('customer rules and budget boundaries', () => {
  assert.equal(isIncludedMainProject('Assa Abloy Opening Solutions'), true);
  assert.equal(isIncludedMainProject('SNPAC'), false);
  assert.equal(isIncludedMainProject('ABLOY OY'), false);
  assert.equal(isIncludedMainProject('Massachusetts'), false);
  assert.equal(budgetStatus(100, null), 'missing');
  assert.equal(budgetStatus(80, 100), 'near');
  assert.equal(budgetStatus(100, 100), 'near');
  assert.equal(budgetStatus(101, 100), 'over');
  assert.equal(budgetStatus(1, 0), 'over');
  assert.equal(budgetStatus(0, 0), 'within');
});

test('browser origin is checked against the visited host, not the server bind address', () => {
  const request = (origin: string) => new Request('http://0.0.0.0:3000/api/import', { headers: { host: 'localhost:3000', origin } });
  assert.equal(checkOrigin(request('http://localhost:3000')), null);
  assert.equal(checkOrigin(request('https://other.example'))?.status, 403);
});

test('real UBW workbook reconciles to independent source totals', async () => {
  const parsed = await excelAdapter.parse(await readFile(fixture));
  assert.equal(parsed.summary.acceptedRows, 792);
  assert.equal(parsed.summary.excludedRows, 218);
  assert.equal(parsed.summary.skippedSummaryRows, 1);
  assert.equal(parsed.summary.workOrders, 85);
  assert.equal(parsed.summary.mainProjects, 7);
  assert.equal(parsed.summary.hours, 2320);
  assert.equal(parsed.summary.dateFrom, '2026-09-01');
  assert.equal(parsed.summary.dateTo, '2026-10-30');
  assert.equal(parsed.summary.reportPeriod, '202609–202611');
  assert.equal(parsed.summary.excludedProjects.length, 3);
  assert.ok(parsed.workOrders.every(w => w.client === '170' && /assa/i.test(w.mainName)));
  assert.equal(weeklyHours(parsed.entries).reduce((s, w) => s + w.hours, 0), 2320);
});

test('duplicate rows and negative corrections are retained; grand total excluded', async () => {
  const correction = [...row]; correction[9] = -1;
  const total = Array(10).fill(''); total[9] = 7;
  const parsed = await excelAdapter.parse(workbook([row, row, correction, total]));
  assert.equal(parsed.summary.hours, 7);
  assert.equal(parsed.entries.length, 3);
  assert.equal(parsed.workOrders.length, 1);
});

test('invalid ASSA rows and files without ASSA are rejected', async () => {
  const broken = [...row]; broken[9] = 'ej timmar';
  await assert.rejects(async () => excelAdapter.parse(workbook([row, broken])), /1 fel/);
  const date = [...row]; date[8] = '2026-02-30';
  await assert.rejects(async () => excelAdapter.parse(workbook([date])), /Datum/);
  const other = [...row]; other[1] = 'SNPAC';
  await assert.rejects(async () => excelAdapter.parse(workbook([other])), /inga tidrader/);
});

let testDirectory: string;
after(async () => { await closeDatabase(); if (testDirectory) await rm(testDirectory, { recursive: true, force: true }); });

test('snapshots are atomic, idempotent and preserve estimates across replacement and restart', async () => {
  testDirectory = await mkdtemp(path.join(tmpdir(), 'projektledaren-test-'));
  process.env.LOCAL_DATA_DIR = testDirectory;
  delete process.env.DATABASE_URL;
  const buffer = workbook([row, row]);
  const parsed = await excelAdapter.parse(buffer);
  await importSnapshot(parsed, 'first.xlsx', buffer);
  let data = await dashboard();
  assert.equal(data.entries.length, 2);
  assert.equal(data.entries.reduce((s, e) => s + e.hours, 0), 8);
  const key = data.workOrders[0].key;
  await saveEstimate(key, 10);
  assert.deepEqual(await importSnapshot(parsed, 'same.xlsx', buffer), { duplicate: true });
  assert.equal((await dashboard()).history.length, 1);

  // Correction replaces both old rows and preserves the estimate under the stable ID.
  const updated = [...row]; updated[9] = 3; updated[5] = 'Nytt namn';
  const correctedBuffer = workbook([updated]);
  await importSnapshot(await excelAdapter.parse(correctedBuffer), 'corrected.xlsx', correctedBuffer);
  data = await dashboard();
  assert.equal(data.entries.length, 1);
  assert.equal(data.entries[0].hours, 3);
  assert.equal(data.workOrders[0].estimate, 10);
  assert.equal(data.workOrders[0].name, 'Nytt namn');

  // A failed transaction cannot leave a partial snapshot active.
  await assert.rejects(() => importSnapshot({ ...parsed, entries: [{ ...parsed.entries[0], workOrderKey: 'unknown' }] }, 'bad.xlsx', Buffer.from('bad')));
  assert.equal((await dashboard()).currentImport?.filename, 'corrected.xlsx');
  assert.equal((await dashboard()).history.length, 2);
  await closeDatabase();
  data = await dashboard();
  assert.equal(data.workOrders[0].estimate, 10);
  assert.equal(data.entries[0].hours, 3);
  await saveEstimate(key, 0);
  assert.equal((await dashboard()).workOrders[0].estimate, 0);
  await saveEstimate(key, null);
  assert.equal((await dashboard()).workOrders[0].estimate, null);
});
