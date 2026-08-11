import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { of } from 'rxjs';
import { SkipTransform, TransformInterceptor } from './transform.interceptor';

function makeContext(): ExecutionContext {
  return {
    switchToHttp: () => ({ getResponse: () => ({ statusCode: 200 }) }),
    getHandler: () => jest.fn(),
  } as unknown as ExecutionContext;
}

function makeCallHandler(value: unknown): CallHandler {
  return { handle: () => of(value) };
}

describe('TransformInterceptor', () => {
  it('should be defined', () => {
    expect(new TransformInterceptor(new Reflector())).toBeDefined();
  });

  it('wraps the response in {statusCode, message, data} by default', (done) => {
    const interceptor = new TransformInterceptor(new Reflector());
    interceptor.intercept(makeContext(), makeCallHandler({ id: '1' })).subscribe((result) => {
      expect(result).toEqual({ statusCode: 200, message: 'success', data: { id: '1' } });
      done();
    });
  });

  it('passes the value through unwrapped for a route decorated with @SkipTransform', (done) => {
    const reflector = { get: jest.fn().mockReturnValue(true) } as unknown as Reflector;
    const interceptor = new TransformInterceptor(reflector);
    const value = { type: 'domain', data: { table: 'org_members' } };
    interceptor.intercept(makeContext(), makeCallHandler(value)).subscribe((result) => {
      expect(result).toBe(value);
      done();
    });
  });

  it('SkipTransform sets the metadata key TransformInterceptor reads', () => {
    class Fixture {
      @SkipTransform()
      method() {}
    }
    const reflector = new Reflector();
    expect(reflector.get('skipTransform', Fixture.prototype.method)).toBe(true);
  });
});
