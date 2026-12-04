import { IsBoolean, IsDateString, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateAssociateDto {
  @IsNotEmpty({ message: 'O nome é obrigatório.' })
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  cpf?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data de nascimento inválida.' })
  birthDate?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data de admissão inválida.' })
  admissionDate?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Data de associação inválida.' })
  associationDate?: string;

  @IsOptional()
  @IsString()
  cardNumber?: string;

  @IsOptional()
  @IsBoolean()
  cardRetrieved?: boolean;

  @IsOptional()
  @IsDateString()
  cardRetrievedAt?: string;

  @IsOptional()
  @IsString({ message: 'As observações devem ser um texto válido.' })
  @MaxLength(300, { message: 'As observações devem ter no máximo 300 caracteres.' })
  observations?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'O campo de brinde recebido deve ser booleano.' })
  giftReceived?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'O campo de afastamento por gestação deve ser booleano.' })
  maternityLeave?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'O campo de afastamento por INSS deve ser booleano.' })
  inssLeave?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
