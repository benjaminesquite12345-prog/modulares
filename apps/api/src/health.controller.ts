import { Controller, Get } from '@nestjs/common';
import { Public } from './common/decorators';
import { MailService } from './mail/mail.service';

@Controller('health')
export class HealthController {
  constructor(private readonly mail: MailService) {}

  @Public()
  @Get()
  health() {
    return { status: 'ok', ...(this.mail.reviewMode ? { reviewMode: true } : {}) };
  }
}
