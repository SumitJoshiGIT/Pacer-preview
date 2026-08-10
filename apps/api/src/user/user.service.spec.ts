import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { UserService } from './user.service';
import { PG_POOL } from '../database/database.module';

describe('UserService', () => {
  let service: UserService;
  const query = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService, { provide: PG_POOL, useValue: { query } }],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const userRow = {
    id: 'u1',
    name: 'Ada',
    email: 'ada@example.com',
    handle: 'ada',
    created_at: 't1',
    updated_at: 't2',
  };

  describe('findMe / findOne', () => {
    it('findMe delegates to findOne and maps the row', async () => {
      query.mockResolvedValueOnce({ rows: [userRow] });
      await expect(service.findMe('u1')).resolves.toEqual({
        id: 'u1',
        name: 'Ada',
        email: 'ada@example.com',
        handle: 'ada',
        createdAt: 't1',
        updatedAt: 't2',
      });
    });

    it('throws NotFoundException when the user does not exist', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateMe / update', () => {
    it('updateMe delegates to update', async () => {
      query.mockResolvedValueOnce({
        rows: [{ ...userRow, name: 'Ada Lovelace' }],
      });
      await service.updateMe('u1', { name: 'Ada Lovelace' });

      expect(query.mock.calls[0][0]).toContain('SET name = $1');
      expect(query.mock.calls[0][1]).toEqual(['Ada Lovelace', 'u1']);
    });

    it('short-circuits to findOne when no fields are provided', async () => {
      query.mockResolvedValueOnce({ rows: [userRow] });
      await service.update('u1', {});
      expect(query).toHaveBeenCalledTimes(1);
      expect(query.mock.calls[0][0]).toContain('SELECT * FROM users WHERE id');
    });

    it('maps a duplicate email to ConflictException naming the email', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: '23505' }),
      );
      await expect(
        service.update('u1', { email: 'taken@example.com' }),
      ).rejects.toMatchObject({
        message: 'Email "taken@example.com" is already in use',
      });
    });

    it('rethrows a conflict unchanged when the update did not touch email (no message to attach)', async () => {
      const original = Object.assign(new Error('dup'), { code: '23505' });
      query.mockRejectedValueOnce(original);
      await expect(service.update('u1', { name: 'New Name' })).rejects.toBe(
        original,
      );
    });

    it('maps a duplicate handle to ConflictException naming the handle', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: '23505' }),
      );
      await expect(
        service.update('u1', { handle: 'taken' }),
      ).rejects.toMatchObject({
        message: 'Handle "taken" is already in use',
      });
    });

    it('combines email and handle into one message when both are being changed', async () => {
      query.mockRejectedValueOnce(
        Object.assign(new Error('dup'), { code: '23505' }),
      );
      await expect(
        service.update('u1', { email: 'taken@example.com', handle: 'taken' }),
      ).rejects.toMatchObject({
        message: 'Email or handle is already in use',
      });
    });

    it('throws NotFoundException when the update matches no row', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.update('missing', { name: 'X' })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('throws NotFoundException when nothing was deleted', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 });
      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('resolves when a row was deleted', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 });
      await expect(service.remove('u1')).resolves.toBeUndefined();
    });
  });

  describe('findAll', () => {
    it('delegates to paginate over the users table', async () => {
      query
        .mockResolvedValueOnce({ rows: [userRow] })
        .mockResolvedValueOnce({ rows: [{ count: '1' }] });
      const result = await service.findAll({});
      expect(result.items).toEqual([
        {
          id: 'u1',
          name: 'Ada',
          email: 'ada@example.com',
          handle: 'ada',
          createdAt: 't1',
          updatedAt: 't2',
        },
      ]);
      expect(result.total).toBe(1);
    });

    it('adds an ILIKE filter across name/email/handle when search is provided, shared by both count and data queries', async () => {
      query
        .mockResolvedValueOnce({ rows: [userRow] })
        .mockResolvedValueOnce({ rows: [{ count: '1' }] });

      await service.findAll({ search: 'ada' });

      const [dataSql, dataValues] = query.mock.calls[0];
      expect(dataSql).toContain('WHERE name ILIKE $1 OR email ILIKE $1 OR handle ILIKE $1');
      expect(dataValues[0]).toBe('%ada%');

      const [countSql, countValues] = query.mock.calls[1];
      expect(countSql).toContain('WHERE name ILIKE $1 OR email ILIKE $1 OR handle ILIKE $1');
      expect(countValues).toEqual(['%ada%']);
    });
  });
});
