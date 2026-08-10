import { Test, TestingModule } from '@nestjs/testing';
import { ReportService } from './report.service';
import { PG_POOL } from '../database/database.module';

describe('ReportService', () => {
  let service: ReportService;
  const query = jest.fn();

  const reportRow = {
    id: 'r1',
    org_id: 'org-1',
    project_id: null,
    type: 'usage',
    status: 'queued',
    object_key: null,
    created_at: 't',
  };

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ReportService, { provide: PG_POOL, useValue: { query } }],
    }).compile();

    service = module.get<ReportService>(ReportService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('queries all reports (no WHERE, no params) when no orgId is given', async () => {
      query.mockResolvedValueOnce({ rows: [reportRow] });
      const result = await service.findAll();

      expect(query.mock.calls[0][0]).not.toContain('WHERE');
      expect(query.mock.calls[0]).toHaveLength(1); // called with just the SQL string, no params arg
      expect(result).toEqual([
        {
          id: 'r1',
          orgId: 'org-1',
          type: 'usage',
          status: 'queued',
          createdAt: 't',
        },
      ]);
    });

    it('scopes to org_id when provided', async () => {
      query.mockResolvedValueOnce({ rows: [reportRow] });
      await service.findAll('org-1');

      expect(query.mock.calls[0][0]).toContain('WHERE org_id = $1');
      expect(query.mock.calls[0][1]).toEqual(['org-1']);
    });

    it('maps object_key to url and treats null project_id/object_key as undefined', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            ...reportRow,
            project_id: 'p1',
            object_key: 's3://bucket/report.pdf',
          },
        ],
      });
      const [report] = await service.findAll('org-1');
      expect(report.projectId).toBe('p1');
      expect(report.url).toBe('s3://bucket/report.pdf');
    });
  });

  describe('create', () => {
    it('always creates with status "queued", defaulting projectId to null', async () => {
      query.mockResolvedValueOnce({ rows: [reportRow] });
      await service.create({ orgId: 'org-1', type: 'usage' });

      expect(query.mock.calls[0][0]).toContain(`'queued'`);
      expect(query.mock.calls[0][1]).toEqual(['org-1', null, 'usage']);
    });

    it('maps a missing org/project FK to NotFoundException', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('fk'), { code: '23503' }),
      );
      await expect(
        service.create({ orgId: 'missing-org', type: 'usage' }),
      ).rejects.toMatchObject({
        message: 'Organization or project not found',
      });
    });
  });
});
