import { buildSetClause } from './build-set-clause';

describe('buildSetClause', () => {
  it('builds a comma-separated SET fragment with 1-based placeholders by default', () => {
    const { setSql, values } = buildSetClause({
      name: 'Acme',
      status: 'active',
    });
    expect(setSql).toBe('name = $1, status = $2');
    expect(values).toEqual(['Acme', 'active']);
  });

  it('skips fields whose value is undefined (field the caller did not send)', () => {
    const { setSql, values } = buildSetClause({
      name: 'Acme',
      status: undefined,
      description: 'desc',
    });
    expect(setSql).toBe('name = $1, description = $2');
    expect(values).toEqual(['Acme', 'desc']);
  });

  it('does NOT skip null — an explicit null is a real value to set, distinct from an omitted field', () => {
    const { setSql, values } = buildSetClause({
      name: 'Acme',
      description: null,
    });
    expect(setSql).toBe('name = $1, description = $2');
    expect(values).toEqual(['Acme', null]);
  });

  it('offsets placeholders when startIndex is provided (e.g. after WHERE-clause params)', () => {
    const { setSql, values } = buildSetClause(
      { name: 'Acme', status: 'active' },
      3,
    );
    expect(setSql).toBe('name = $3, status = $4');
    expect(values).toEqual(['Acme', 'active']);
  });

  it('returns an empty fragment and no values when every field is undefined', () => {
    const { setSql, values } = buildSetClause({
      name: undefined,
      status: undefined,
    });
    expect(setSql).toBe('');
    expect(values).toEqual([]);
  });

  it('returns an empty fragment for an empty input object', () => {
    const { setSql, values } = buildSetClause({});
    expect(setSql).toBe('');
    expect(values).toEqual([]);
  });
});
