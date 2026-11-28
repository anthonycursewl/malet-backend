import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, Min } from 'class-validator';

/**
 * Body de `PATCH /accounts/:id/balance`.
 *
 * Reemplaza al `@Body('balance')` sin validación: un string, `NaN` o un valor
 * con más de dos decimales llegaba hasta el caso de uso y corrompía el saldo.
 */
export class UpdateBalanceDto {
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Balance must be a number with at most 2 decimal places.' },
  )
  @Min(0, { message: 'Balance cannot be negative.' })
  @IsNotEmpty({ message: 'Balance is required.' })
  balance: number;
}
