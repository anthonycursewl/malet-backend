import {
  Body,
  Controller,
  Inject,
  Post,
  Get,
  UseGuards,
  Query,
  Param,
  Put,
  Delete,
} from '@nestjs/common';
import { TransactionDto } from 'src/context/wallet/application/dtos/transaction.dto';
import { CompleteTransactionDto } from 'src/context/wallet/application/dtos/complete-transaction.dto';

import {
  SAVE_TRANSACTION_USECASE,
  SaveTransactionUseCase,
} from 'src/context/wallet/domain/ports/in/save-transaction.usecase';
import {
  GET_HISTORY_TRANSACTION_USECASE,
  GetHistoryTransactionUseCase,
} from 'src/context/wallet/domain/ports/in/get-history-transaction.usecase';
import {
  COMPLETE_TRANSACTION_USECASE,
  CompleteTransactionUseCase,
} from 'src/context/wallet/domain/ports/in/complete-transaction.usecase';
import {
  DELETE_TRANSACTION_USECASE,
  DeleteTransactionUseCase,
} from 'src/context/wallet/domain/ports/in/delete-transaction.usecase';
import {
  RESTORE_TRANSACTION_USECASE,
  RestoreTransactionUseCase,
} from 'src/context/wallet/domain/ports/in/restore-transaction.usecase';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';

import { CurrentUser } from 'src/auth/decorators/current-user.decorator';
import { AllowScopes } from 'src/auth/decorators/api-scopes.decorator';
import {
  TransactionTagRepository,
  TRANSACTION_TAG_REPOSITORY_PORT,
} from 'src/context/wallet/domain/ports/out/transaction-tag.repository';

@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionController {
  constructor(
    @Inject(SAVE_TRANSACTION_USECASE)
    private readonly saveTransactionUseCase: SaveTransactionUseCase,
    @Inject(GET_HISTORY_TRANSACTION_USECASE)
    private readonly getHistoryTransactionUseCase: GetHistoryTransactionUseCase,
    @Inject(COMPLETE_TRANSACTION_USECASE)
    private readonly completeTransactionUseCase: CompleteTransactionUseCase,
    @Inject(DELETE_TRANSACTION_USECASE)
    private readonly deleteTransactionUseCase: DeleteTransactionUseCase,
    @Inject(RESTORE_TRANSACTION_USECASE)
    private readonly restoreTransactionUseCase: RestoreTransactionUseCase,
    @Inject(TRANSACTION_TAG_REPOSITORY_PORT)
    private readonly tagRepository: TransactionTagRepository,
  ) {}

  @Post('save')
  @AllowScopes('transactions:write')
  async save(
    @CurrentUser() user: { userId: string; email: string },
    @Body() tx: TransactionDto,
  ) {
    const transaction = await this.saveTransactionUseCase.execute(
      user.userId,
      tx,
    );

    const tags = await this.tagRepository.findByTransactionId(
      transaction.getId(),
    );

    return {
      ...transaction.toPrimitives(),
      tags: tags.map((t) => t.toPrimitives()),
    };
  }

  @Get('history')
  @AllowScopes('transactions:read')
  async history(
    @CurrentUser() user: { userId: string; email: string },
    @Query()
    query: {
      cursor?: string;
      take?: string;
      account_id?: string;
      types?: string;
      tags?: string;
      startDate?: string;
      endDate?: string;
      deleted?: string;
    },
  ) {
    const take = query.take ? Number(query.take) : 10;
    const cursor = query.cursor;

    let transactionTypes: string[] | undefined;
    if (query.types) {
      transactionTypes = query.types.split(',');
    }

    let tags: string[] | undefined;
    if (query.tags) {
      tags = query.tags.split(',');
    }

    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;

    const deleted =
      typeof query.deleted !== 'undefined'
        ? query.deleted === 'true'
        : undefined;

    const options = {
      take,
      user_id: user.userId,
      cursor,
      transactionTypes,
      tags,
      startDate,
      endDate,
      deleted,
    };

    const transactions = await this.getHistoryTransactionUseCase.execute({
      ...options,
      id: query.account_id || user.userId,
      type: query.account_id ? 'by_account_id' : 'by_user_id',
    });

    const nextCursor =
      transactions.length === take
        ? // Preferir index_id (snowflake) como cursor si está disponible.
          // Si no existe, usar el id interno como fallback.
          transactions[transactions.length - 1].getIndexId()
          ? transactions[transactions.length - 1].getIndexId()!.toString()
          : transactions[transactions.length - 1].getId()
        : null;

    const data = transactions.map((tx) => tx.toPrimitives());

    return { data, nextCursor };
  }

  @Put('complete/:id')
  @AllowScopes('transactions:write')
  async complete(
    @CurrentUser() user: { userId: string; email: string },
    @Param('id') id: string,
    @Body() dto: CompleteTransactionDto,
  ) {
    const updatedTransaction = await this.completeTransactionUseCase.execute(
      user.userId,
      id,
      dto.type,
    );
    return updatedTransaction.toPrimitives();
  }

  @Delete(':index_id')
  @AllowScopes('transactions:write')
  async delete(
    @CurrentUser() user: { userId: string; email: string },
    @Param('index_id') index_id: string,
  ) {
    const deleted = await this.deleteTransactionUseCase.execute(
      user.userId,
      index_id,
    );

    return deleted.toPrimitives();
  }

  @Post('restore/:index_id')
  @AllowScopes('transactions:write')
  async restore(
    @CurrentUser() user: { userId: string; email: string },
    @Param('index_id') index_id: string,
  ) {
    const restored = await this.restoreTransactionUseCase.execute(
      user.userId,
      index_id,
    );

    return restored.toPrimitives();
  }
}
