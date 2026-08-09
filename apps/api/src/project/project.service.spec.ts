import { Test, TestingModule } from '@nestjs/testing';
import { ProjectService } from './project.service';
import { PG_POOL } from '../database/database.module';

describe('ProjectService', () => {
  let service: ProjectService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [ProjectService, { provide: PG_POOL, useValue: { query: jest.fn() } }],
    }).compile();

    service = module.get<ProjectService>(ProjectService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
