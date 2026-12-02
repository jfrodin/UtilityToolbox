import { createHash, randomUUID } from 'node:crypto';
import { database } from './db';
import type { DashboardData, ImportRecord, ImportSummary, ParsedSource, TimeEntry, WorkOrder } from './types';

export async function importSnapshot(parsed: ParsedSource, filename: string, buffer: Buffer) {
  const db = await database();
  const fingerprint = createHash('sha256').update(buffer).digest('hex');
  return db.transaction(async tx => {
    // Serialize imports across server processes; readers continue seeing the old complete snapshot until COMMIT.
    await tx.query('SELECT singleton FROM app_state WHERE singleton = 1 FOR UPDATE');
    const current = await tx.query<{ fingerprint: string }>('SELECT i.fingerprint FROM imports i JOIN app_state s ON i.id=s.active_import_id WHERE s.singleton=1');
    if (current.rows[0]?.fingerprint === fingerprint) return { duplicate: true };
    const id = randomUUID();
    await tx.query('INSERT INTO imports(id, filename, source, fingerprint, summary) VALUES ($1,$2,$3,$4,$5::jsonb)', [id, filename.slice(0, 255), parsed.source, fingerprint, JSON.stringify(parsed.summary)]);
    await tx.query(`INSERT INTO work_orders(key,client,main_id,main_name,project_id,project_name,order_id,name)
      SELECT key,client,"mainId","mainName","projectId","projectName",id,name
      FROM jsonb_to_recordset($1::jsonb) AS x(key text,client text,"mainId" text,"mainName" text,"projectId" text,"projectName" text,id text,name text)
      ON CONFLICT(key) DO UPDATE SET main_name=excluded.main_name,project_name=excluded.project_name,name=excluded.name`, [JSON.stringify(parsed.workOrders)]);
    await tx.query(`INSERT INTO time_entries(import_id,work_order_key,resource_id,resource,item_date,hours,timecode,activity,description)
      SELECT $1,"workOrderKey","resourceId",resource,date::date,hours,timecode,activity,text
      FROM jsonb_to_recordset($2::jsonb) AS x("workOrderKey" text,"resourceId" text,resource text,date text,hours numeric,timecode text,activity text,text text)`, [id, JSON.stringify(parsed.entries)]);
    await tx.query('UPDATE app_state SET active_import_id=$1 WHERE singleton=1', [id]);
    return { duplicate: false };
  });
}

type ImportRow = { id: string; filename: string; imported_at: Date | string; summary: ImportSummary };
const mapImport = (r: ImportRow): ImportRecord => ({ id: r.id, filename: r.filename, importedAt: new Date(r.imported_at).toISOString(), summary: r.summary });

export async function dashboard(): Promise<DashboardData> {
  const db = await database();
  // Capture the active ID once. Every subsequent read refers to that immutable snapshot.
  const active = await db.query<ImportRow>('SELECT i.* FROM imports i JOIN app_state s ON i.id=s.active_import_id WHERE s.singleton=1');
  const history = await db.query<ImportRow>('SELECT * FROM imports ORDER BY imported_at DESC LIMIT 10');
  if (!active.rows.length) return { workOrders: [], entries: [], currentImport: null, history: history.rows.map(mapImport) };
  const id = active.rows[0].id;
  const wo = await db.query<WorkOrder>(`SELECT w.key,w.client,w.main_id AS "mainId",w.main_name AS "mainName",w.project_id AS "projectId",w.project_name AS "projectName",w.order_id AS id,w.name,e.hours::float8 AS estimate
    FROM work_orders w LEFT JOIN estimates e ON e.work_order_key=w.key
    WHERE EXISTS(SELECT 1 FROM time_entries t WHERE t.work_order_key=w.key AND t.import_id=$1)
    ORDER BY w.main_name,w.project_name,w.name`, [id]);
  const entries = await db.query<TimeEntry>(`SELECT work_order_key AS "workOrderKey",resource_id AS "resourceId",resource,to_char(item_date,'YYYY-MM-DD') AS date,hours::float8 AS hours,timecode,activity,description AS text FROM time_entries WHERE import_id=$1 ORDER BY item_date DESC,id DESC`, [id]);
  return { workOrders: wo.rows, entries: entries.rows, currentImport: mapImport(active.rows[0]), history: history.rows.map(mapImport) };
}

export async function saveEstimate(key: string, hours: number | null) {
  const db = await database();
  if (hours === null) await db.query('DELETE FROM estimates WHERE work_order_key=$1', [key]);
  else await db.query('INSERT INTO estimates(work_order_key,hours) VALUES($1,$2) ON CONFLICT(work_order_key) DO UPDATE SET hours=excluded.hours,updated_at=NOW()', [key, hours]);
}
