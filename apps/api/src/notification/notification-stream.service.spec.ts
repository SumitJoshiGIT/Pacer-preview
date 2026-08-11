import { Test, TestingModule } from '@nestjs/testing';
import { firstValueFrom } from 'rxjs';
import { NotificationStreamService } from './notification-stream.service';

interface FakeClient {
  connect: jest.Mock;
  query: jest.Mock;
  end: jest.Mock;
  on: jest.Mock;
  emit: (event: string, ...args: unknown[]) => void;
}

const clients: FakeClient[] = [];

function makeFakeClient(): FakeClient {
  const handlers: Record<string, Array<(...args: unknown[]) => void>> = {};
  const client: FakeClient = {
    connect: jest.fn().mockResolvedValue(undefined),
    query: jest.fn().mockResolvedValue(undefined),
    end: jest.fn().mockResolvedValue(undefined),
    on: jest.fn((event: string, handler: (...args: unknown[]) => void) => {
      (handlers[event] ??= []).push(handler);
      return client;
    }),
    emit: (event: string, ...args: unknown[]) => {
      for (const handler of handlers[event] ?? []) handler(...args);
    },
  };
  return client;
}

jest.mock('pg', () => ({
  Client: jest.fn().mockImplementation(() => {
    const client = makeFakeClient();
    clients.push(client);
    return client;
  }),
}));

describe('NotificationStreamService', () => {
  let service: NotificationStreamService;

  beforeEach(async () => {
    clients.length = 0;
    const module: TestingModule = await Test.createTestingModule({
      providers: [NotificationStreamService],
    }).compile();
    service = module.get(NotificationStreamService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('connects and issues LISTEN on the notifications channel during module init', async () => {
    await service.onModuleInit();
    expect(clients).toHaveLength(1);
    expect(clients[0].connect).toHaveBeenCalledTimes(1);
    expect(clients[0].query).toHaveBeenCalledWith('LISTEN notifications_channel');
  });

  it('delivers a NOTIFY payload only to subscribers for the matching userId', async () => {
    await service.onModuleInit();
    const forU1 = firstValueFrom(service.subscribe('u-1'));
    const forU2Events: unknown[] = [];
    const sub = service.subscribe('u-2').subscribe((e) => forU2Events.push(e));

    clients[0].emit('notification', {
      channel: 'notifications_channel',
      payload: JSON.stringify({ userId: 'u-1', id: 'n-1' }),
    });

    await expect(forU1).resolves.toEqual({ id: 'n-1' });
    expect(forU2Events).toHaveLength(0);
    sub.unsubscribe();
  });

  it('ignores notifications on a different channel', async () => {
    await service.onModuleInit();
    const events: unknown[] = [];
    const sub = service.subscribe('u-1').subscribe((e) => events.push(e));

    clients[0].emit('notification', {
      channel: 'some_other_channel',
      payload: JSON.stringify({ userId: 'u-1', id: 'n-1' }),
    });

    expect(events).toHaveLength(0);
    sub.unsubscribe();
  });

  it('does not throw and does not emit on a malformed payload', async () => {
    await service.onModuleInit();
    const events: unknown[] = [];
    const sub = service.subscribe('u-1').subscribe((e) => events.push(e));

    expect(() =>
      clients[0].emit('notification', { channel: 'notifications_channel', payload: 'not-json' }),
    ).not.toThrow();

    expect(events).toHaveLength(0);
    sub.unsubscribe();
  });

  it('reconnects with backoff when the LISTEN connection ends unexpectedly', async () => {
    jest.useFakeTimers();
    await service.onModuleInit();
    expect(clients).toHaveLength(1);

    clients[0].emit('end');
    // First reconnect attempt backs off ~1s (jittered 50%-100%) — advance
    // past the ceiling of that window.
    jest.advanceTimersByTime(1_000);
    await Promise.resolve();
    await Promise.resolve();

    expect(clients).toHaveLength(2);
    expect(clients[1].connect).toHaveBeenCalledTimes(1);
  });

  it('a subsequent "error" after "end" does not stack a second reconnect attempt', async () => {
    jest.useFakeTimers();
    await service.onModuleInit();

    clients[0].emit('end');
    clients[0].emit('error', new Error('boom'));
    jest.advanceTimersByTime(1_000);
    await Promise.resolve();
    await Promise.resolve();

    // Only one reconnect happened, not two, despite two disconnect signals.
    expect(clients).toHaveLength(2);
  });

  it('ends the client and stops reconnecting on module destroy', async () => {
    await service.onModuleInit();
    // onModuleInit is intentionally fire-and-forget (see its doc comment) —
    // flush the microtask queue so connect()'s internal awaits (client.
    // connect(), client.query()) finish and `this.client` is actually set
    // before destroying, otherwise this assertion would race it.
    await Promise.resolve();
    await Promise.resolve();

    service.onModuleDestroy();
    expect(clients[0].end).toHaveBeenCalledTimes(1);

    jest.useFakeTimers();
    clients[0].emit('end');
    jest.advanceTimersByTime(60_000);
    expect(clients).toHaveLength(1); // no reconnect attempted after destroy
  });
});
