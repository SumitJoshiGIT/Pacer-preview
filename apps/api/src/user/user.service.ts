import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Pool } from 'pg';
import { buildSetClause } from '../database/build-set-clause';
import { PG_POOL } from '../database/database.module';
import { paginate } from '../database/paginate';
import { throwOnPgWriteError } from '../database/pg-errors';
import { FindUsersQueryDto } from './dto/find-users-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './interfaces/user.interface';

interface UserRow {
  id: string;
  name: string;
  email: string;
  handle: string;
  created_at: string;
  updated_at: string;
}

function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    handle: row.handle,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

@Injectable()
export class UserService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  findMe(userId: string): Promise<User> {
    return this.findOne(userId);
  }

  updateMe(userId: string, dto: UpdateUserDto): Promise<User> {
    return this.update(userId, dto);
  }

  findAll(query: FindUsersQueryDto): Promise<PaginatedResult<User>> {
    const values: unknown[] = [];
    let whereSql = '';
    if (query.search) {
      values.push(`%${query.search}%`);
      whereSql = ` WHERE name ILIKE $${values.length} OR email ILIKE $${values.length} OR handle ILIKE $${values.length}`;
    }

    return paginate<UserRow, User>(this.pool, {
      selectSql: `SELECT * FROM users${whereSql}`,
      countSql: `SELECT COUNT(*) FROM users${whereSql}`,
      values,
      page: query.page,
      limit: query.limit,
      mapRow: mapUserRow,
    });
  }

  async findOne(userId: string): Promise<User> {
    const result = await this.pool.query<UserRow>(`SELECT * FROM users WHERE id = $1`, [userId]);
    if (result.rows.length === 0) {
      throw new NotFoundException('User not found');
    }
    return mapUserRow(result.rows[0]);
  }

  async update(userId: string, dto: UpdateUserDto): Promise<User> {
    const { setSql, values } = buildSetClause({ name: dto.name, email: dto.email, handle: dto.handle });
    if (!setSql) {
      return this.findOne(userId);
    }

    let result: { rows: UserRow[] };
    try {
      result = await this.pool.query<UserRow>(
        `UPDATE users SET ${setSql}, updated_at = now() WHERE id = $${values.length + 1} RETURNING *`,
        [...values, userId],
      );
    } catch (err) {
      const conflict =
        dto.email && dto.handle
          ? 'Email or handle is already in use'
          : dto.email
            ? `Email "${dto.email}" is already in use`
            : dto.handle
              ? `Handle "${dto.handle}" is already in use`
              : undefined;
      throwOnPgWriteError(err, { conflict });
    }

    if (result.rows.length === 0) {
      throw new NotFoundException('User not found');
    }
    return mapUserRow(result.rows[0]);
  }

  async remove(userId: string): Promise<void> {
    const result = await this.pool.query(`DELETE FROM users WHERE id = $1 RETURNING id`, [userId]);
    if (result.rowCount === 0) {
      throw new NotFoundException('User not found');
    }
  }
}
