/**
 * Builds a "col1 = $1, col2 = $2" SQL fragment from a column->value map,
 * skipping undefined values (an UpdateDto field the caller didn't send).
 * Shared by every service's partial-update method so each one doesn't
 * hand-roll the same "only SET what was provided" branching.
 */
export function buildSetClause(
  fields: Record<string, unknown>,
  startIndex = 1,
): { setSql: string; values: unknown[] } {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  const setSql = entries.map(([column], i) => `${column} = $${startIndex + i}`).join(', ');
  const values = entries.map(([, value]) => value);
  return { setSql, values };
}
