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
import { OrgRolesGuard } from '../common/authorization/org-roles.guard';
import { RequireOrgRole } from '../common/authorization/org-roles.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdateOrgDto } from './dto/update-org.dto';
import { UpdateOrgMemberDto } from './dto/update-org-member.dto';
import { OrgService } from './org.service';

@UseGuards(JwtAuthGuard, OrgRolesGuard)
@Controller('orgs')
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.orgService.findAll(query);
  }

  // No role check — creating an org has no org context to check against
  // yet. The creator becomes its first admin as part of this call
  // (OrgService.create), which is what makes every other org route's role
  // check meaningful for them afterward.
  @Post()
  create(@Body() dto: CreateOrgDto, @Req() req: AuthenticatedRequest) {
    return this.orgService.create(dto, requireUserId(req));
  }

  @Get(':orgId')
  findOne(@Param('orgId') orgId: string) {
    return this.orgService.findOne(orgId);
  }

  @RequireOrgRole(['admin'])
  @Patch(':orgId')
  update(@Param('orgId') orgId: string, @Body() dto: UpdateOrgDto) {
    return this.orgService.update(orgId, dto);
  }

  @RequireOrgRole(['admin'])
  @Delete(':orgId')
  remove(@Param('orgId') orgId: string) {
    return this.orgService.remove(orgId);
  }

  @Get(':orgId/members')
  listMembers(@Param('orgId') orgId: string) {
    return this.orgService.listMembers(orgId);
  }

  // No POST here — adding a member is InvitationController's
  // POST /orgs/:orgId/invitations now; membership only follows acceptance.

  @RequireOrgRole(['admin'])
  @Patch(':orgId/members/:userId')
  updateMember(
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateOrgMemberDto,
  ) {
    return this.orgService.updateMember(orgId, userId, dto);
  }

  @RequireOrgRole(['admin'])
  @Delete(':orgId/members/:userId')
  removeMember(@Param('orgId') orgId: string, @Param('userId') userId: string) {
    return this.orgService.removeMember(orgId, userId);
  }
}
