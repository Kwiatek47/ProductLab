import { IsEmail, IsString, Length, Matches } from 'class-validator';

/** Body of POST /api/auth/register (spec 001/R1). */
export class RegisterDto {
  @IsEmail({}, { message: 'must be an email' })
  email!: string;

  @IsString({ message: 'must be a string' })
  @Length(8, 72, { message: 'must have 8 to 72 characters' })
  password!: string;

  @IsString({ message: 'must be a string' })
  @Length(1, 40, { message: 'must have 1 to 40 characters' })
  @Matches(/\S/, { message: 'must not be blank' })
  displayName!: string;
}

/** Body of POST /api/auth/login (spec 001/R3). */
export class LoginDto {
  @IsEmail({}, { message: 'must be an email' })
  email!: string;

  @IsString({ message: 'must be a string' })
  @Length(1, 72, { message: 'must have 1 to 72 characters' })
  password!: string;
}
