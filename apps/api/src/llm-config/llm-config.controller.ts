import { Body, Controller, Delete, Get, Param, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../common/authorization/permissions.guard';
import { RequirePermission } from '../common/authorization/permissions.decorator';
import { UpdateLlmConfigDto } from './dto/update-llm-config.dto';
import { LlmConfigService } from './llm-config.service';

@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('orgs/:orgId/llm-config')
export class LlmConfigController {
  constructor(private readonly llmConfigService: LlmConfigService) {}

  @RequirePermission('org:ai:read')
  @Get()
  async getConfig(@Param('orgId') orgId: string) {
    return {
      config: await this.llmConfigService.getForOrg(orgId),
      supportedProviders: this.llmConfigService.listSupportedProviders()
    };
  }

  @RequirePermission('org:ai:manage')
  @Put()
  update(@Param('orgId') orgId: string, @Body() dto: UpdateLlmConfigDto) {
    return this.llmConfigService.upsert(orgId, dto);
  }

  @RequirePermission('org:ai:manage')
  @Delete()
  async remove(@Param('orgId') orgId: string) {
    await this.llmConfigService.remove(orgId);
    return { removed: true };
  }
}
