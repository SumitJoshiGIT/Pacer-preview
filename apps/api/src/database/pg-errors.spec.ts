import { ConflictException, NotFoundException } from '@nestjs/common';
import { throwOnPgWriteError } from './pg-errors';

describe('throwOnPgWriteError', () => {
  function pgError(code: string): Error {
    return Object.assign(new Error('pg error'), { code });
  }

  it('maps a unique_violation (23505) to ConflictException with the given message', () => {
    expect(() =>
      throwOnPgWriteError(pgError('23505'), { conflict: 'Already exists' }),
    ).toThrow(ConflictException);
    try {
      throwOnPgWriteError(pgError('23505'), { conflict: 'Already exists' });
    } catch (err) {
      expect((err as Error).message).toBe('Already exists');
    }
  });

  it('maps a foreign_key_violation (23503) to NotFoundException with the given message', () => {
    expect(() =>
      throwOnPgWriteError(pgError('23503'), { missingRef: 'Parent not found' }),
    ).toThrow(NotFoundException);
  });

  it('rethrows a unique_violation unchanged when no conflict message was provided (not expected on this insert)', () => {
    const original = pgError('23505');
    expect(() => throwOnPgWriteError(original, {})).toThrow(original);
  });

  it('rethrows a foreign_key_violation unchanged when no missingRef message was provided', () => {
    const original = pgError('23503');
    expect(() => throwOnPgWriteError(original, {})).toThrow(original);
  });

  it('rethrows any other pg error code unchanged', () => {
    const original = pgError('23514'); // check_violation, not handled here
    expect(() =>
      throwOnPgWriteError(original, { conflict: 'x', missingRef: 'y' }),
    ).toThrow(original);
  });

  it('rethrows a non-pg error unchanged', () => {
    const original = new TypeError('not a pg error');
    expect(() => throwOnPgWriteError(original, { conflict: 'x' })).toThrow(
      original,
    );
  });

  it('rethrows a non-Error thrown value unchanged', () => {
    expect(() =>
      throwOnPgWriteError('a plain string throw', { conflict: 'x' }),
    ).toThrow('a plain string throw');
  });
});
