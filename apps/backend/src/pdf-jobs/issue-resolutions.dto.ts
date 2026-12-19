import { ResolutionKind } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class IssueResolutionsDto {
  @IsEnum(ResolutionKind)
  kind!: ResolutionKind;
}
