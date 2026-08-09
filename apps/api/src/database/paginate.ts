import type { Pool } from 'pg';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';

export interface PaginateOptions<Row, T> {
  /** Full query, e.g. "SELECT * FROM projects WHERE org_id = $1" — no ORDER BY / LIMIT. */
  selectSql: string;
  /** Same predicate as selectSql, e.g. "SELECT COUNT(*) FROM projects WHERE org_id = $1". */
  countSql: string;
  /** Bind values for $1..$n shared by both selectSql and countSql. */
  values: unknown[];
  page?: number;
  limit?: number;
  mapRow: (row: Row) => T;
}

export async function paginate<Row, T>(pool: Pool, options: PaginateOptions<Row, T>): Promise<PaginatedResult<T>> {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const offset = (page - 1) * limit;

  const limitIndex = options.values.length + 1;
  const offsetIndex = options.values.length + 2;
  const dataSql = `${options.selectSql} ORDER BY created_at DESC LIMIT $${limitIndex} OFFSET $${offsetIndex}`;

  const [dataResult, countResult] = await Promise.all([
    pool.query(dataSql, [...options.values, limit, offset]),
    pool.query(options.countSql, options.values),
  ]);

  return {
    items: dataResult.rows.map(options.mapRow),
    page,
    limit,
    total: Number(countResult.rows[0].count),
  };
}
