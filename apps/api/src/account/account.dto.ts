import { IsIn, IsString, Length, Matches } from 'class-validator';
import { Language } from '../generated/prisma/client';

/** Body of PUT /api/users/me (spec 001/R8). Both fields are required. */
export class UpdateProfileDto {
  @IsString({ message: 'must be a string' })
  @Length(1, 40, { message: 'must have 1 to 40 characters' })
  @Matches(/\S/, { message: 'must not be blank' })
  displayName!: string;

  @IsIn(Object.values(Language), { message: 'must be PL or EN' })
  defaultLanguage!: Language;
}
