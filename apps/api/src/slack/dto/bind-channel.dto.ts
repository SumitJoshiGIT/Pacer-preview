import { IsNotEmpty, IsString } from 'class-validator';

export class BindChannelDto {
  @IsString()
  @IsNotEmpty()
  channelId: string;
}
