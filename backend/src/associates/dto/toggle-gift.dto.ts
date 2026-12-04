import { IsBoolean, IsOptional } from 'class-validator';

export class ToggleGiftDto {
  @IsOptional()
  @IsBoolean({ message: 'O campo de brinde recebido deve ser booleano.' })
  giftReceived?: boolean;
}
