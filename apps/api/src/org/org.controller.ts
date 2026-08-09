import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { AddOrgMemberDto } from './dto/add-org-member.dto';
import { CreateOrgDto } from './dto/create-org.dto';
import { UpdateOrgDto } from './dto/update-org.dto';
import { UpdateOrgMemberDto } from './dto/update-org-member.dto';
import { OrgService } from './org.service';

@UseGuards(JwtAuthGuard)
@Controller('orgs')
export class OrgController {
  constructor(private readonly orgService: OrgService) {}

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.orgService.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateOrgDto) {
    return this.orgService.create(dto);
  }

  @Get(':orgId')
  findOne(@Param('orgId') orgId: string) {
    return this.orgService.findOne(orgId);
  }

  @Patch(':orgId')
  update(@Param('orgId') orgId: string, @Body() dto: UpdateOrgDto) {
    return this.orgService.update(orgId, dto);
  }

  @Delete(':orgId')
  remove(@Param('orgId') orgId: string) {
    return this.orgService.remove(orgId);
  }

  @Get(':orgId/members')
  listMembers(@Param('orgId') orgId: string) {
    return this.orgService.listMembers(orgId);
  }

  @Post(':orgId/members')
  addMember(@Param('orgId') orgId: string, @Body() dto: AddOrgMemberDto) {
    return this.orgService.addMember(orgId, dto);
  }

  @Patch(':orgId/members/:userId')
  updateMember(
    @Param('orgId') orgId: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateOrgMemberDto,
  ) {
    return this.orgService.updateMember(orgId, userId, dto);
  }

  @Delete(':orgId/members/:userId')
  removeMember(@Param('orgId') orgId: string, @Param('userId') userId: string) {
    return this.orgService.removeMember(orgId, userId);
  }
}
