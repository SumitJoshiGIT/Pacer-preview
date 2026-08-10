import type { UserRole } from '../../user/interfaces/user.interface';

/** The org_role enum's values (infra/postgres/init.sql), mirrored here for DTO validation. */
export const ORG_ROLES: UserRole[] = ['admin', 'lead', 'developer'];
