import type { Pool } from 'pg';
import { paginate } from './paginate';

describe('paginate', () => {
  function mockPool(rows: unknown[], count: number): Pool {
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows }) // data query
      .mockResolvedValueOnce({ rows: [{ count: String(count) }] }); // count query
    return { query } as unknown as Pool;
  }

  const baseOptions = {
    selectSql: 'SELECT * FROM projects WHERE org_id = $1',
    countSql: 'SELECT COUNT(*) FROM projects WHERE org_id = $1',
    values: ['org-1'],
    mapRow: (row: { id: string }) => ({ id: row.id }),
  };

  it('defaults to page 1, limit 20 when neither is provided', async () => {
    const pool = mockPool([{ id: 'a' }], 1);
    const result = await paginate(pool, baseOptions);

    expect(result.page).toBe(1);
    expect(result.limit).toBe(20);
    const [dataSql, dataParams] = (pool.query as jest.Mock).mock.calls[0];
    expect(dataSql).toBe(
      'SELECT * FROM projects WHERE org_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3',
    );
    expect(dataParams).toEqual(['org-1', 20, 0]);
  });

  it('computes the correct offset for later pages', async () => {
    const pool = mockPool([], 0);
    await paginate(pool, { ...baseOptions, page: 3, limit: 10 });

    const [, dataParams] = (pool.query as jest.Mock).mock.calls[0];
    expect(dataParams).toEqual(['org-1', 10, 20]); // (page 3 - 1) * limit 10
  });

  it('clamps limit to a maximum of 100', async () => {
    const pool = mockPool([], 0);
    const result = await paginate(pool, { ...baseOptions, limit: 500 });
    expect(result.limit).toBe(100);
  });

  it('clamps limit to a minimum of 1', async () => {
    const pool = mockPool([], 0);
    const result = await paginate(pool, { ...baseOptions, limit: 0 });
    expect(result.limit).toBe(1);
  });

  it('clamps a zero or negative page to 1', async () => {
    const pool = mockPool([], 0);
    const result = await paginate(pool, { ...baseOptions, page: -5 });
    expect(result.page).toBe(1);
  });

  it('passes the shared values array unchanged to the count query', async () => {
    const pool = mockPool([], 0);
    await paginate(pool, baseOptions);

    const [countSql, countParams] = (pool.query as jest.Mock).mock.calls[1];
    expect(countSql).toBe(baseOptions.countSql);
    expect(countParams).toEqual(['org-1']);
  });

  it('maps every row through mapRow and converts the count to a number', async () => {
    const pool = mockPool([{ id: 'a' }, { id: 'b' }], 42);
    const result = await paginate(pool, baseOptions);

    expect(result.items).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(result.total).toBe(42);
    expect(typeof result.total).toBe('number');
  });

  it('offsets LIMIT/OFFSET placeholders past however many bind values selectSql already uses', async () => {
    const pool = mockPool([], 0);
    await paginate(pool, {
      ...baseOptions,
      values: ['org-1', 'active', 'lead'],
    });

    const [dataSql] = (pool.query as jest.Mock).mock.calls[0];
    expect(dataSql).toContain('LIMIT $4 OFFSET $5');
  });
});
