import { Test, TestingModule } from '@nestjs/testing';
import { NotificationService } from './notification.service';
import { PG_POOL } from '../database/database.module';

describe('NotificationService', () => {
  let service: NotificationService;
  const query = jest.fn();

  beforeEach(async () => {
    query.mockReset();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationService,
        { provide: PG_POOL, useValue: { query } },
      ],
    }).compile();

    service = module.get<NotificationService>(NotificationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('findAll', () => {
    it('scopes to the given user and maps every row, newest first', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: 'n1',
            type: 'info',
            title: 'Welcome',
            message: 'Hi there',
            read: false,
            created_at: 't',
            invitation_id: null,
            invitation_scope: null,
            invitation_status: null,
            invitation_org_id: null,
            invitation_project_id: null,
            invitation_role: null,
          },
        ],
      });

      const result = await service.findAll('u1');

      expect(query.mock.calls[0][0]).toContain('WHERE n.user_id = $1');
      expect(query.mock.calls[0][0]).toContain('ORDER BY n.created_at DESC');
      expect(query.mock.calls[0][1]).toEqual(['u1']);
      expect(result).toEqual([
        {
          id: 'n1',
          type: 'info',
          title: 'Welcome',
          message: 'Hi there',
          read: false,
          createdAt: 't',
          invitation: undefined,
        },
      ]);
    });

    it('nests invitation details for invitation-type rows via the LEFT JOIN', async () => {
      query.mockResolvedValueOnce({
        rows: [
          {
            id: 'n2',
            type: 'invitation',
            title: 'You were invited',
            message: 'Join Acme as admin',
            read: false,
            created_at: 't',
            invitation_id: 'inv-1',
            invitation_scope: 'org',
            invitation_status: 'pending',
            invitation_org_id: 'org-1',
            invitation_project_id: null,
            invitation_role: 'admin',
          },
        ],
      });

      const result = await service.findAll('u1');

      expect(result[0].invitation).toEqual({
        id: 'inv-1',
        scope: 'org',
        status: 'pending',
        orgId: 'org-1',
        projectId: undefined,
        role: 'admin',
      });
    });

    it('returns an empty array when the user has no notifications', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.findAll('u1')).resolves.toEqual([]);
    });
  });

  describe('create', () => {
    it('inserts and maps the returned row', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 'n1', type: 'invitation', title: 'Hi', message: 'msg', read: false, created_at: 't' }],
      });

      const result = await service.create({
        orgId: 'org-1',
        userId: 'u1',
        title: 'Hi',
        message: 'msg',
        type: 'invitation',
        invitationId: 'inv-1',
      });

      expect(query.mock.calls[0][1]).toEqual(['org-1', 'u1', 'invitation', 'inv-1', 'Hi', 'msg']);
      expect(result).toEqual({ id: 'n1', type: 'invitation', title: 'Hi', message: 'msg', read: false, createdAt: 't' });
    });

    it('defaults type to info and invitationId to null when omitted', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 'n1', type: 'info', title: 'Hi', message: 'msg', read: false, created_at: 't' }],
      });

      await service.create({ orgId: 'org-1', userId: 'u1', title: 'Hi', message: 'msg' });

      expect(query.mock.calls[0][1]).toEqual(['org-1', 'u1', 'info', null, 'Hi', 'msg']);
    });
  });

  describe('markRead', () => {
    it('scopes the update to the given user and throws when no row matches', async () => {
      query.mockResolvedValueOnce({ rows: [] });
      await expect(service.markRead('n1', 'u1')).rejects.toThrow('Notification not found');
      expect(query.mock.calls[0][1]).toEqual(['n1', 'u1']);
    });

    it('returns the updated row', async () => {
      query.mockResolvedValueOnce({
        rows: [{ id: 'n1', type: 'info', title: 'Hi', message: 'msg', read: true, created_at: 't' }],
      });
      await expect(service.markRead('n1', 'u1')).resolves.toEqual({
        id: 'n1',
        type: 'info',
        title: 'Hi',
        message: 'msg',
        read: true,
        createdAt: 't',
      });
    });
  });

  describe('unreadCount', () => {
    it('returns the count as a number', async () => {
      query.mockResolvedValueOnce({ rows: [{ count: '3' }] });
      await expect(service.unreadCount('u1')).resolves.toBe(3);
    });
  });
});
