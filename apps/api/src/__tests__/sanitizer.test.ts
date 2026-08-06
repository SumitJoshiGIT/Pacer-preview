import { describe, it, expect } from 'vitest';
import { sanitizePayload } from '../services/sanitizer.js';

describe('sanitizePayload', () => {
  it('redacts emails from strings', () => {
    const input = 'Contact me at alice@example.com';
    const out = sanitizePayload(input);
    expect(typeof out).toBe('string');
    expect(out).not.toContain('alice@example.com');
    expect(String(out)).toContain('[redacted-email]');
  });

  it('recurses into objects and arrays', () => {
    const input = {
      user: 'bob',
      email: 'bob@acme.com',
      nested: [{ note: 'hello joe@foo.org' }]
    };
    const out = sanitizePayload(input) as any;
    expect(out.email).toContain('[redacted-email]');
    expect(out.nested[0].note).toContain('[redacted-email]');
  });
});
