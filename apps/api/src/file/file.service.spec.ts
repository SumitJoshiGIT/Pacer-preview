import { Test, TestingModule } from '@nestjs/testing';
import { NotImplementedException } from '@nestjs/common';
import { FileService } from './file.service';

// FileService is currently a stub — every method throws
// NotImplementedException, same "wired for a future pass" pattern as
// PaymentService (see payment.service.spec.ts). These tests only guard
// that stub contract; replace with real coverage once file storage/upload
// is actually implemented, don't just delete.
describe('FileService (stub)', () => {
  let service: FileService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [FileService],
    }).compile();

    service = module.get<FileService>(FileService);
  });

  // None of these are declared `async` despite the Promise<...> return
  // type — they throw synchronously, so this needs a plain toThrow(), not
  // .rejects.toThrow() (see payment.service.spec.ts for why that matters).
  it('findAll is not yet implemented', () => {
    expect(() => service.findAll()).toThrow(NotImplementedException);
  });

  it('upload is not yet implemented', () => {
    const file = {} as Express.Multer.File;
    expect(() => service.upload(file, { projectId: 'p1' })).toThrow(
      NotImplementedException,
    );
  });

  it('findOne is not yet implemented', () => {
    expect(() => service.findOne('f1')).toThrow(NotImplementedException);
  });

  it('remove is not yet implemented', () => {
    expect(() => service.remove('f1')).toThrow(NotImplementedException);
  });
});
