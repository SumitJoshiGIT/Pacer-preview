import { Global, Module } from '@nestjs/common';
import { OrgRolesController, PermissionsController } from './role.controller';
import { RoleService } from './role.service';

// Global like DatabaseModule (database.module.ts) — RoleService is a
// cross-cutting authorization dependency (PermissionsGuard needs it in
// every module that guards a route: org, project, team, invitation, ...),
// not something each of those modules should have to import individually.
@Global()
@Module({
  controllers: [OrgRolesController, PermissionsController],
  providers: [RoleService],
  exports: [RoleService],
})
export class RoleModule {}
