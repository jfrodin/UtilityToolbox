export interface TimeEntry {
  workOrderKey: string;
  resourceId: string;
  resource: string;
  date: string;
  hours: number;
  timecode: string;
  activity: string;
  text: string;
}

export interface WorkOrder {
  key: string;
  client: string;
  mainId: string;
  mainName: string;
  projectId: string;
  projectName: string;
  id: string;
  name: string;
  estimate: number | null;
}

export interface ImportSummary {
  acceptedRows: number;
  skippedSummaryRows: number;
  excludedRows: number;
  excludedProjects: { id: string; name: string; rows: number }[];
  workOrders: number;
  mainProjects: number;
  hours: number;
  dateFrom: string;
  dateTo: string;
  reportPeriod: string | null;
}

export interface ParsedSource {
  source: 'excel' | 'ubw';
  workOrders: WorkOrder[];
  entries: TimeEntry[];
  summary: ImportSummary;
}

// A future UBW adapter will return this same model. Source-specific parsing stays outside the database and UI.
export interface TimeSourceAdapter<Input> {
  parse(input: Input): ParsedSource | Promise<ParsedSource>;
}

export interface ImportRecord {
  id: string;
  filename: string;
  importedAt: string;
  summary: ImportSummary;
}

export interface DashboardData {
  workOrders: WorkOrder[];
  entries: TimeEntry[];
  currentImport: ImportRecord | null;
  history: ImportRecord[];
}
