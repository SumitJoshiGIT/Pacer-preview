import { Test, TestingModule } from '@nestjs/testing';
import { firstValueFrom } from 'rxjs';
import { DomainEventsStreamService } from './domain-events-stream.service';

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

describe('DomainEventsStreamService', () => {
  let service: DomainEventsStreamService;

  beforeEach(async () => {
    clients.length = 0;
    const module: TestingModule = await Test.createTestingModule({
      providers: [DomainEventsStreamService],
    }).compile();
    service = module.get(DomainEventsStreamService);
  });

  it('connects and issues LISTEN on the domain events channel during module init', async () => {
    await service.onModuleInit();
    expect(clients).toHaveLength(1);
    expect(clients[0].query).toHaveBeenCalledWith('LISTEN domain_events_channel');
  });

  it('broadcasts a parsed payload to every subscriber, unfiltered', async () => {
    await service.onModuleInit();
    const a = firstValueFrom(service.subscribeAll());
    const b = firstValueFrom(service.subscribeAll());

    clients[0].emit('notification', {
      channel: 'domain_events_channel',
      payload: JSON.stringify({ table: 'invitations', op: 'UPDATE', orgId: 'org-1', projectId: null }),
    });

    await expect(a).resolves.toEqual({ table: 'invitations', op: 'UPDATE', orgId: 'org-1', projectId: null });
    await expect(b).resolves.toEqual({ table: 'invitations', op: 'UPDATE', orgId: 'org-1', projectId: null });
  });

  it('ignores payloads on a different channel', async () => {
    await service.onModuleInit();
    const events: unknown[] = [];
    const sub = service.subscribeAll().subscribe((e) => events.push(e));

    clients[0].emit('notification', {
      channel: 'notifications_channel',
      payload: JSON.stringify({ table: 'invitations', op: 'UPDATE', orgId: 'org-1' }),
    });

    expect(events).toHaveLength(0);
    sub.unsubscribe();
  });

  it('does not throw on a malformed payload', async () => {
    await service.onModuleInit();
    expect(() =>
      clients[0].emit('notification', { channel: 'domain_events_channel', payload: 'not-json' }),
    ).not.toThrow();
  });
});
