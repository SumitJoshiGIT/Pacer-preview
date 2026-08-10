import { Test, TestingModule } from '@nestjs/testing';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let service: HealthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [HealthService],
    }).compile();

    service = module.get<HealthService>(HealthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('check', () => {
    it('reports status "ok"', () => {
      expect(service.check().status).toBe('ok');
    });

    it('returns a timestamp that is a valid, current ISO-8601 string', () => {
      const before = Date.now();
      const { timestamp } = service.check();
      const after = Date.now();

      const parsed = new Date(timestamp).getTime();
      expect(parsed).toBeGreaterThanOrEqual(before);
      expect(parsed).toBeLessThanOrEqual(after);
      expect(timestamp).toBe(new Date(parsed).toISOString());
    });

    it('returns a fresh timestamp on every call', () => {
      const first = service.check().timestamp;
      jest.useFakeTimers().setSystemTime(new Date(Date.parse(first) + 1000));
      const second = service.check().timestamp;
      jest.useRealTimers();

      expect(second).not.toBe(first);
    });
  });
});
