import { ConflictException, NotFoundException } from '@nestjs/common';

interface PgError extends Error {
  code?: string;
}

function isPgError(err: unknown): err is PgError {
  return err instanceof Error && 'code' in err;
}

/**
 * Translate Postgres write-time error codes into HTTP exceptions. Callers pass
 * a message only for the violations that are actually possible on that insert;
 * anything else (including non-pg errors) rethrows unchanged.
 */
export function throwOnPgWriteError(err: unknown, messages: { conflict?: string; missingRef?: string }): never {
  if (isPgError(err)) {
    if (err.code === '23505' && messages.conflict) {
      throw new ConflictException(messages.conflict);
    }
    if (err.code === '23503' && messages.missingRef) {
      throw new NotFoundException(messages.missingRef);
    }
  }
  throw err;
}
