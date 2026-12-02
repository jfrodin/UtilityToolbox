// Keep customer rules independent of Excel and the future UBW API.
export function isIncludedMainProject(name: string): boolean {
  return /\bassa\b/i.test(name);
}

export function workOrderKey(client: string, main: string, project: string, order: string): string {
  return JSON.stringify([client, main, project, order]);
}

export function budgetStatus(hours: number, estimate: number | null): 'missing' | 'over' | 'near' | 'within' {
  if (estimate === null) return 'missing';
  if (hours > estimate) return 'over';
  if (estimate > 0 && hours / estimate >= 0.8) return 'near';
  return 'within';
}
