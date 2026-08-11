import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InvitationService } from './invitation.service';
import { PG_POOL } from '../database/database.module';
import { NotificationService } from '../notification/notification.service';

jest.mock('../utils/mailer', () => ({
  sendMail: jest.fn().mockResolvedValue(undefined),
}));
import { sendMail } from '../utils/mailer';

describe('InvitationService', () => {
  let service: InvitationService;
  const query = jest.fn();
  // accept() runs its membership-write + status-update in a transaction via
  // pool.connect() — everything else goes through `query` above.
  const clientQuery = jest.fn();
  const release = jest.fn();
  const connect = jest.fn(async () => ({ query: clientQuery, release }));
  const notificationCreate = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    clientQuery.mockReset();
    release.mockReset();
    connect.mockReset();
    connect.mockImplementation(async () => ({ query: clientQuery, release }));
    notificationCreate.mockReset();
    (sendMail as jest.Mock).mockClear();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InvitationService,
        { provide: PG_POOL, useValue: { query, connect } },
        { provide: NotificationService, useValue: { create: notificationCreate } },
      ],
    }).compile();

    service = module.get<InvitationService>(InvitationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  const orgInvitationRow = {
    id: 'inv-1',
    scope: 'org',
    org_id: 'org-1',
    project_id: null,
    invited_user_id: 'u1',
    invited_by_user_id: 'admin-1',
    role: 'developer',
    status: 'pending',
    created_at: 't',
    responded_at: null,
  };

  describe('createOrgInvitation', () => {
    it('creates a pending invitation, a notification, and sends an email', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [{ id: 'org-1', name: 'Acme' }] }) // getOrgOrThrow
        .mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'b@example.com', name: 'B' }] }) // getUserOrThrow
        .mockResolvedValueOnce({ rowCount: 0 }) // existing org_members check
        .mockResolvedValueOnce({ rows: [orgInvitationRow] }); // INSERT INTO invitations

      const result = await service.createOrgInvitation('org-1', { userId: 'u1', role: 'developer' }, 'admin-1');

      expect(result).toEqual({
        id: 'inv-1',
        scope: 'org',
        orgId: 'org-1',
        projectId: undefined,
        invitedUserId: 'u1',
        invitedByUserId: 'admin-1',
        role: 'developer',
        status: 'pending',
        createdAt: 't',
        respondedAt: undefined,
      });
      expect(notificationCreate).toHaveBeenCalledWith({
        orgId: 'org-1',
        userId: 'u1',
        title: "You've been invited to join Acme",
        message: 'Role: developer',
        type: 'invitation',
        invitationId: 'inv-1',
      });
      expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: 'b@example.com' }));
    });

    it('rejects with ConflictException when the user is already an org member', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [{ id: 'org-1', name: 'Acme' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'b@example.com', name: 'B' }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await expect(
        service.createOrgInvitation('org-1', { userId: 'u1', role: 'developer' }, 'admin-1'),
      ).rejects.toThrow(ConflictException);
      expect(notificationCreate).not.toHaveBeenCalled();
      expect(sendMail).not.toHaveBeenCalled();
    });

    it('maps a duplicate pending invitation to ConflictException', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [{ id: 'org-1', name: 'Acme' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'u1', email: 'b@example.com', name: 'B' }] })
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));

      await expect(
        service.createOrgInvitation('org-1', { userId: 'u1', role: 'developer' }, 'admin-1'),
      ).rejects.toMatchObject({ message: 'This user already has a pending invitation to this organization' });
    });
  });

  describe('createProjectInvitation', () => {
    it('allows inviting a user who is not an org member, scoping the notification to the project', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [{ id: 'proj-1', org_id: 'org-1', name: 'Website' }] }) // getProjectOrThrow
        .mockResolvedValueOnce({ rows: [{ id: 'u2', email: 'c@example.com', name: 'C' }] }) // getUserOrThrow
        .mockResolvedValueOnce({ rowCount: 0 }) // existing project_members check
        .mockResolvedValueOnce({
          rows: [{ ...orgInvitationRow, scope: 'project', project_id: 'proj-1', invited_user_id: 'u2', role: 'Reviewer' }],
        });

      const result = await service.createProjectInvitation('proj-1', { userId: 'u2', role: 'Reviewer' }, 'admin-1');

      expect(result.scope).toBe('project');
      expect(result.projectId).toBe('proj-1');
      expect(notificationCreate).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'You\'ve been invited to join the project "Website"' }),
      );
    });

    it('rejects with ConflictException when the user is already a project member', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [{ id: 'proj-1', org_id: 'org-1', name: 'Website' }] })
        .mockResolvedValueOnce({ rows: [{ id: 'u2', email: 'c@example.com', name: 'C' }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      await expect(
        service.createProjectInvitation('proj-1', { userId: 'u2', role: 'Reviewer' }, 'admin-1'),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('accept', () => {
    it('inserts into org_members, marks the invitation accepted, and marks the notification read (org scope)', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] }); // getPendingInvitationForUser
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('UPDATE invitations')) {
          return { rows: [{ ...orgInvitationRow, status: 'accepted', responded_at: 't2' }] };
        }
        return { rows: [] };
      });
      query.mockResolvedValueOnce({ rowCount: 1 }); // markLinkedNotificationRead

      const result = await service.accept('inv-1', 'u1');

      expect(result.status).toBe('accepted');
      const memberInsert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO org_members'));
      expect(memberInsert[1]).toEqual(['org-1', 'u1', 'developer']);
      expect(clientQuery.mock.calls.map(([sql]) => sql)[0]).toBe('BEGIN');
      expect(clientQuery.mock.calls.map(([sql]) => sql).at(-1)).toBe('COMMIT');
      expect(release).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenLastCalledWith(expect.stringContaining('UPDATE notifications'), ['inv-1', 'u1']);
    });

    it('inserts into project_members for a project-scope invitation', async () => {
      const projectInvitation = { ...orgInvitationRow, scope: 'project', project_id: 'proj-1', role: 'Reviewer' };
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [projectInvitation] });
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('UPDATE invitations')) {
          return { rows: [{ ...projectInvitation, status: 'accepted', responded_at: 't2' }] };
        }
        return { rows: [] };
      });
      query.mockResolvedValueOnce({ rowCount: 1 });

      await service.accept('inv-1', 'u1');

      const memberInsert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO project_members'));
      expect(memberInsert[1]).toEqual(['proj-1', 'u1', 'Reviewer']);
    });

    it('throws NotFoundException when the invitation does not exist', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.accept('missing', 'u1')).rejects.toThrow(NotFoundException);
      expect(connect).not.toHaveBeenCalled();
    });

    it("throws ForbiddenException when the invitation isn't addressed to the caller", async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] });
      await expect(service.accept('inv-1', 'someone-else')).rejects.toThrow(ForbiddenException);
      expect(connect).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the invitation is no longer pending', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'declined' }] });
      await expect(service.accept('inv-1', 'u1')).rejects.toThrow(ConflictException);
      expect(connect).not.toHaveBeenCalled();
    });

    it('throws ConflictException when the invitation has expired', async () => {
      query.mockResolvedValueOnce({ rowCount: 1 }); // expireStalePending flips this row
      query.mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'expired' }] });
      await expect(service.accept('inv-1', 'u1')).rejects.toMatchObject({
        message: 'This invitation has expired',
      });
      expect(connect).not.toHaveBeenCalled();
    });

    it('rolls back and maps a membership-insert conflict (race condition) to ConflictException', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] });
      clientQuery.mockImplementation(async (sql: string) => {
        if (typeof sql === 'string' && sql.startsWith('INSERT INTO org_members')) {
          throw Object.assign(new Error('dup'), { code: '23505' });
        }
        return { rows: [] };
      });

      await expect(service.accept('inv-1', 'u1')).rejects.toMatchObject({
        message: "You're already a member of this org",
      });
      expect(clientQuery).toHaveBeenCalledWith('ROLLBACK');
      expect(release).toHaveBeenCalledTimes(1);
    });
  });

  describe('decline', () => {
    it('marks the invitation declined and the notification read', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [orgInvitationRow] }) // getPendingInvitationForUser
        .mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'declined', responded_at: 't2' }] }) // UPDATE invitations
        .mockResolvedValueOnce({ rowCount: 1 }); // markLinkedNotificationRead

      const result = await service.decline('inv-1', 'u1');
      expect(result.status).toBe('declined');
      expect(connect).not.toHaveBeenCalled(); // decline never touches membership tables
    });

    it("throws ForbiddenException when declining someone else's invitation", async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] });
      await expect(service.decline('inv-1', 'someone-else')).rejects.toThrow(ForbiddenException);
    });
  });

  describe('revoke', () => {
    it('revokes a pending org-scope invitation, matching orgId, and frees the pending slot', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 }) // expireStalePending
        .mockResolvedValueOnce({ rows: [orgInvitationRow] }) // SELECT
        .mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'revoked', responded_at: 't2' }] }) // UPDATE
        .mockResolvedValueOnce({ rowCount: 1 }); // markLinkedNotificationRead

      const result = await service.revoke('inv-1', { orgId: 'org-1' });

      expect(result.status).toBe('revoked');
      expect(query.mock.calls[2][0]).toContain("SET status = 'revoked'");
      expect(query).toHaveBeenLastCalledWith(expect.stringContaining('UPDATE notifications'), ['inv-1', 'u1']);
    });

    it('revokes a pending project-scope invitation, matching projectId', async () => {
      const projectInvitation = { ...orgInvitationRow, scope: 'project', project_id: 'proj-1' };
      query
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rows: [projectInvitation] })
        .mockResolvedValueOnce({ rows: [{ ...projectInvitation, status: 'revoked', responded_at: 't2' }] })
        .mockResolvedValueOnce({ rowCount: 1 });

      const result = await service.revoke('inv-1', { projectId: 'proj-1' });
      expect(result.status).toBe('revoked');
    });

    it('throws NotFoundException when the invitation does not exist', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }).mockResolvedValueOnce({ rows: [] });
      await expect(service.revoke('missing', { orgId: 'org-1' })).rejects.toThrow(NotFoundException);
    });

    it("throws NotFoundException when the scope doesn't match (can't revoke another org's invitation by guessing an id)", async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }).mockResolvedValueOnce({ rows: [orgInvitationRow] });
      await expect(service.revoke('inv-1', { orgId: 'someone-elses-org' })).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException when the invitation has expired', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 1 }) // expireStalePending flips this row
        .mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'expired' }] });
      await expect(service.revoke('inv-1', { orgId: 'org-1' })).rejects.toMatchObject({
        message: 'This invitation has already expired',
      });
    });

    it('throws ConflictException when the invitation is no longer pending', async () => {
      query
        .mockResolvedValueOnce({ rowCount: 0 })
        .mockResolvedValueOnce({ rows: [{ ...orgInvitationRow, status: 'accepted' }] });
      await expect(service.revoke('inv-1', { orgId: 'org-1' })).rejects.toMatchObject({
        message: 'This invitation has already been accepted',
      });
    });
  });

  describe('findMine', () => {
    it('scopes to invited_user_id', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] });
      const result = await service.findMine('u1');
      expect(query.mock.calls[1][1]).toEqual(['u1']);
      expect(result).toHaveLength(1);
    });
  });

  describe('findByOrg', () => {
    it('scopes to org_id and scope=org', async () => {
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [orgInvitationRow] });
      const result = await service.findByOrg('org-1');
      expect(query.mock.calls[1][0]).toContain("scope = 'org'");
      expect(query.mock.calls[1][1]).toEqual(['org-1']);
      expect(result).toHaveLength(1);
    });
  });

  describe('findByProject', () => {
    it('scopes to project_id and scope=project', async () => {
      const projectInvitation = { ...orgInvitationRow, scope: 'project', project_id: 'proj-1' };
      query.mockResolvedValueOnce({ rowCount: 0 }); // expireStalePending
      query.mockResolvedValueOnce({ rows: [projectInvitation] });
      const result = await service.findByProject('proj-1');
      expect(query.mock.calls[1][0]).toContain("scope = 'project'");
      expect(query.mock.calls[1][1]).toEqual(['proj-1']);
      expect(result).toHaveLength(1);
    });
  });
});
