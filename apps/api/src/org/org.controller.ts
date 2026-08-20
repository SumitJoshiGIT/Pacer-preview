import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard, requireUserId, type AuthenticatedRequest } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { RoleService } from '../role/role.service';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdateOrgDto } from './dto/update-org.dto';
import { UpdateOrgMemberDto } from './dto/update-org-member.dto';
import { FindOrgsQueryDto } from './dto/find-orgs-query.dto';
import { OrgService } from './org.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('orgs')
export class OrgController {
  constructor(
    private readonly orgService: OrgService,
    private readonly roleService: RoleService,
  ) {}

  @Get()
  findAll(@Query() query: FindOrgsQueryDto) {
    return this.orgService.findAll(query);
  }

  // No permission check — creating an org has no org context to check
  // against yet. The creator becomes its first admin as part of this call
  // (OrgService.create), which is what makes every other org route's
  // permission check meaningful for them afterward.
  @Post()
  create(@Body() dto: CreateOrgDto, @Req() req: AuthenticatedRequest) {
    return this.orgService.create(dto, requireUserId(req));
  }

  @RequirePermission('org:read')
  @Get(':orgId')
  findOne(@Param('orgId') orgId: string) {
    return this.orgService.findOne(orgId);
  }

  @RequirePermission('org:manage')
  @Patch(':orgId')
  update(@Param('orgId') orgId: string, @Body() dto: UpdateOrgDto) {
    return this.orgService.update(orgId, dto);
  }

  @RequirePermission('org:manage')
  @Delete(':orgId')
  remove(@Param('orgId') orgId: string) {
    return this.orgService.remove(orgId);
  }

  @RequirePermission('org:members:read')
  @Get(':orgId/members')
  listMembers(@Param('orgId') orgId: string) {
    return this.orgService.listMembers(orgId);
  }

  // No @RequirePermission — same self-reporting shape as
  // ProjectController.myPermissions: the caller's own effective permission
  // set for this org, so the frontend can hide/disable controls it already
  // knows would 403 (e.g. the AI Model settings section) instead of only
  // finding out after a failed request.
  @Get(':orgId/permissions')
  async myPermissions(@Param('orgId') orgId: string, @Req() req: AuthenticatedRequest) {
    const permissions = await this.roleService.getEffectivePermissions(requireUserId(req), { orgId });
    return Array.from(permissions).sort();
  }

  // No POST here — adding a member is InvitationController's
  // POST /orgs/:orgId/invitations now; membership only follows acceptance.

  @RequirePermission('org:members:manage')
  @Patch(':orgId/members/:userId')
  updateMember(
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateOrgMemberDto,
  ) {
    return this.orgService.updateMember(orgId, userId, dto);
  }

  @RequirePermission('org:members:manage')
  @Delete(':orgId/members/:userId')
  removeMember(@Param('orgId') orgId: string, @Param('userId') userId: string) {
    return this.orgService.removeMember(orgId, userId);
  }
}
