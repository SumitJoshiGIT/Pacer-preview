import { Test, TestingModule } from '@nestjs/testing';
import { OrgService } from './org.service';
import { PG_POOL } from '../database/database.module';

describe('OrgService', () => {
  let service: OrgService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [OrgService, { provide: PG_POOL, useValue: { query: jest.fn() } }],
    }).compile();

    service = module.get<OrgService>(OrgService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
