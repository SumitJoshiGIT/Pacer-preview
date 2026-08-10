import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { QueryRequestDto } from './dto/query-request.dto';
import { RetrievalService } from './retrieval.service';

@UseGuards(JwtAuthGuard)
@Controller('query')
export class RetrievalController {
  constructor(private readonly retrievalService: RetrievalService) {}

  @Post()
  query(@Body() dto: QueryRequestDto) {
    return this.retrievalService.query(dto);
  }
}
