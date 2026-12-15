/** Редовете от Postgres са в snake_case; API-то и типовете са в camelCase. */
export function camelKey(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

/** Преименува само горното ниво: вложените jsonb обекти вече са в camelCase. */
export function fromRow<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [camelKey(key), value])) as T;
}
