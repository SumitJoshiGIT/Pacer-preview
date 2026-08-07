import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { Project } from './interfaces/project.interface';

@Injectable()
export class ProjectService {
  create(_dto: CreateProjectDto): Promise<Project> {
    throw new NotImplementedException();
  }

  findAll(_query: PaginationQueryDto): Promise<PaginatedResult<Project>> {
    throw new NotImplementedException();
  }

  findOne(_projectId: string): Promise<Project> {
    throw new NotImplementedException();
  }

  update(_projectId: string, _dto: UpdateProjectDto): Promise<Project> {
    throw new NotImplementedException();
  }

  remove(_projectId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
