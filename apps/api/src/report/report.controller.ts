import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportService } from './report.service';

@UseGuards(JwtAuthGuard)
@Controller('reports')
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  @Get()
  findAll(@Query('orgId') orgId?: string) {
    return this.reportService.findAll(orgId);
  }

  @Post()
  create(@Body() dto: CreateReportDto) {
    return this.reportService.create(dto);
  }
}
