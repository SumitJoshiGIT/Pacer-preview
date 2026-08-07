import { Injectable, NotImplementedException } from '@nestjs/common';
import { Notification } from './interfaces/notification.interface';

@Injectable()
export class NotificationService {
  findAll(): Promise<Notification[]> {
    throw new NotImplementedException();
  }
}
