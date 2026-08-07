import { Injectable, NotImplementedException } from '@nestjs/common';
import { CreateReportDto } from './dto/create-report.dto';
import { Report } from './interfaces/report.interface';

@Injectable()
export class ReportService {
  findAll(): Promise<Report[]> {
    throw new NotImplementedException();
  }

  create(_dto: CreateReportDto): Promise<Report> {
    throw new NotImplementedException();
  }
}
