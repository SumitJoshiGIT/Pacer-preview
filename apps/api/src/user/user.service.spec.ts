import { Test, TestingModule } from '@nestjs/testing';
import { UserService } from './user.service';
import { PG_POOL } from '../database/database.module';

describe('UserService', () => {
  let service: UserService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService, { provide: PG_POOL, useValue: { query: jest.fn() } }],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
