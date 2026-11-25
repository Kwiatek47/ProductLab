import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CurrentAuth } from '../auth/auth.decorators';
import type { Authenticated } from '../auth/auth.service';
import type { Page } from '../common/pagination';
import { createValidationPipe, NoInput } from '../common/validation';
import { SessionListItem, SessionListService } from './session-list.service';
import { CreateSessionDto, DeleteSessionQuery, SessionListQuery } from './sessions.dto';
import { SessionsService } from './sessions.service';
import type { SessionDetails, SessionSummary } from './session-views';

/** Contract: docs/api.md, "Sessions and results". Specs 003 and 008. */
@Controller('sessions')
export class SessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly sessionList: SessionListService,
  ) {}

  @Get()
  list(
    @CurrentAuth() auth: Authenticated,
    @Query(createValidationPipe({ transform: true })) query: SessionListQuery,
  ): Promise<Page<SessionListItem>> {
    return this.sessionList.list(auth.user.id, query);
  }

  @Get(':id')
  @NoInput('query')
  details(@CurrentAuth() auth: Authenticated, @Param('id') id: string): Promise<SessionDetails> {
    return this.sessions.details(auth.user.id, id);
  }

  @Post()
  create(@CurrentAuth() auth: Authenticated, @Body() dto: CreateSessionDto): Promise<SessionSummary> {
    return this.sessions.create(auth.user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  delete(
    @CurrentAuth() auth: Authenticated,
    @Param('id') id: string,
    @Query(createValidationPipe()) query: DeleteSessionQuery,
  ): Promise<void> {
    return this.sessions.delete(auth.user.id, id, query.status);
  }
}
