import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto';
import { RoleService } from './role.service';
import type { RoleScope } from './interfaces/role.interface';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('orgs/:orgId/roles')
export class OrgRolesController {
  constructor(private readonly roleService: RoleService) {}

  @RequirePermission('org:roles:read')
  @Get()
  findAll(@Param('orgId') orgId: string, @Query('scope') scope?: RoleScope) {
    return this.roleService.findAllForOrg(orgId, scope);
  }

  @RequirePermission('org:roles:manage')
  @Post()
  create(@Param('orgId') orgId: string, @Body() dto: CreateRoleDto) {
    return this.roleService.create(orgId, dto);
  }

  @RequirePermission('org:roles:manage')
  @Patch(':roleId')
  update(@Param('roleId') roleId: string, @Body() dto: UpdateRoleDto) {
    return this.roleService.update(roleId, dto);
  }

  @RequirePermission('org:roles:manage')
  @Delete(':roleId')
  remove(@Param('roleId') roleId: string) {
    return this.roleService.remove(roleId);
  }

  @RequirePermission('org:roles:read')
  @Get(':roleId/permissions')
  getPermissions(@Param('roleId') roleId: string) {
    return this.roleService.getRolePermissionKeys(roleId);
  }

  @RequirePermission('org:roles:manage')
  @Put(':roleId/permissions')
  setPermissions(@Param('roleId') roleId: string, @Body() dto: SetRolePermissionsDto) {
    return this.roleService.setRolePermissions(roleId, dto.permissionKeys);
  }
}

// Global, non-org-scoped catalog — same shape as OrgTeamsController's
// unguarded reads, just authenticated. Not nested under /orgs/:orgId since
// it isn't org data; every org's roles draw from the same fixed catalog.
@UseGuards(JwtAuthGuard)
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly roleService: RoleService) {}

  @Get()
  list() {
    return this.roleService.listPermissions();
  }
}
