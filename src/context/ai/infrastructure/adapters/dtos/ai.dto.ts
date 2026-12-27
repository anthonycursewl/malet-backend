import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class AiChatMessageDto {
  @IsIn(['system', 'user', 'assistant'])
  role: 'system' | 'user' | 'assistant';

  @IsString()
  @MaxLength(20_000)
  content: string;
}

export class AiChatRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AiChatMessageDto)
  messages: AiChatMessageDto[];

  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerConfigId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  conversationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(32_768)
  maxTokens?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @IsOptional()
  @IsBoolean()
  stream?: boolean;

  @IsOptional()
  @IsIn(['es', 'en'])
  locale?: 'es' | 'en';
}

export class AiCreateConversationDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerConfigId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;
}

export class AiUpdateConversationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  providerConfigId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;
}

export class AiListConversationsQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  includeArchived?: 'true' | 'false';

  @IsOptional()
  @IsString()
  @MaxLength(6)
  limit?: string;
}

export class AiApprovalDecisionDto {
  @IsIn(['approve', 'reject'])
  decision: 'approve' | 'reject';

  @IsOptional()
  @IsString()
  @MaxLength(1_000)
  reason?: string;
}

export class AiFeedbackDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  message_id: string;

  @IsIn(['like', 'dislike'])
  type: 'like' | 'dislike';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  run_id?: string;
}

export class AiConnectProviderDto {
  @IsString()
  @MaxLength(40)
  provider: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsIn(['openai', 'anthropic'])
  format?: 'openai' | 'anthropic';

  @IsString()
  @MaxLength(500)
  apiKey: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  baseUrl?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class AiUpdateProviderDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsIn(['openai', 'anthropic'])
  format?: 'openai' | 'anthropic';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  baseUrl?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
