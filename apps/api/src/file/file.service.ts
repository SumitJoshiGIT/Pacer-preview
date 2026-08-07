import { Injectable, NotImplementedException } from '@nestjs/common';
import { UploadFileDto } from './dto/upload-file.dto';
import { FileResource } from './interfaces/file.interface';

@Injectable()
export class FileService {
  findAll(): Promise<FileResource[]> {
    throw new NotImplementedException();
  }

  upload(
    _file: Express.Multer.File,
    _dto: UploadFileDto,
  ): Promise<FileResource> {
    throw new NotImplementedException();
  }

  findOne(_fileId: string): Promise<FileResource> {
    throw new NotImplementedException();
  }

  remove(_fileId: string): Promise<void> {
    throw new NotImplementedException();
  }
}
