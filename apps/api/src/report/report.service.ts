import { Inject, Injectable } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../database/database.module';
import { throwOnPgWriteError } from '../database/pg-errors';
import { CreateReportDto } from './dto/create-report.dto';
import { Report } from './interfaces/report.interface';

interface ReportRow {
  id: string;
  org_id: string;
  project_id: string | null;
  type: string;
  status: Report['status'];
  object_key: string | null;
  created_at: string;
}

function mapReportRow(row: ReportRow): Report {
  return {
    id: row.id,
    orgId: row.org_id,
    projectId: row.project_id ?? undefined,
    type: row.type,
    status: row.status,
    url: row.object_key ?? undefined,
    createdAt: row.created_at,
  };
}

@Injectable()
export class ReportService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async findAll(orgId?: string): Promise<Report[]> {
    const result = orgId
      ? await this.pool.query<ReportRow>(
          `SELECT * FROM reports WHERE org_id = $1 ORDER BY created_at DESC`,
          [orgId],
        )
      : await this.pool.query<ReportRow>(`SELECT * FROM reports ORDER BY created_at DESC`);
    return result.rows.map(mapReportRow);
  }

  async create(dto: CreateReportDto): Promise<Report> {
    try {
      const result = await this.pool.query<ReportRow>(
        `INSERT INTO reports (org_id, project_id, type, status) VALUES ($1, $2, $3, 'queued') RETURNING *`,
        [dto.orgId, dto.projectId ?? null, dto.type],
      );
      return mapReportRow(result.rows[0]);
    } catch (err) {
      throwOnPgWriteError(err, { missingRef: 'Organization or project not found' });
    }
  }
}
