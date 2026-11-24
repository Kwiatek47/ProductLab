import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Query of a paginated list: `?page=1&limit=20` (docs/api.md, "Common rules"). */
export class PageQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'must be an integer' })
  @Min(1, { message: 'must be at least 1' })
  @Max(10000, { message: 'must be at most 10000' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'must be an integer' })
  @Min(1, { message: 'must be at least 1' })
  @Max(100, { message: 'must be at most 100' })
  limit?: number;
}

/** A paginated list: `{ items, total, page, limit }`. */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** One page of a list that is already in memory. */
export function pageOf<T>(all: readonly T[], query: PageQuery): Page<T> {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  return { items: all.slice((page - 1) * limit, page * limit), total: all.length, page, limit };
}
