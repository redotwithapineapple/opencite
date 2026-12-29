export interface ClientErrorEntry {
  at: number;
  message: string;
}

const errors: ClientErrorEntry[] = [];
const MAX_ERRORS = 5;

export function pushClientError(message: string): void {
  const clean = message.replace(/\s+/g, " ").trim().slice(0, 160);
  if (!clean) return;
  errors.push({ at: Date.now(), message: clean });
  if (errors.length > MAX_ERRORS) errors.shift();
}

export function recentClientErrors(): ClientErrorEntry[] {
  return errors.slice(-MAX_ERRORS);
}
