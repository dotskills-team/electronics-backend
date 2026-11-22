import { Controller, Get } from '@nestjs/common';

import { isSingleCompanyMode } from '../../config/single-company-mode';

/**
 * Public, read-only, secret-free: tells the web app how this installation is
 * configured so it can hide screens that don't apply (read at runtime, so no
 * rebuild of the frontend is needed to change the mode).
 */
@Controller('config')
export class AppConfigController {
  @Get('public')
  getPublicConfig() {
    return {
      success: true,
      data: { singleCompanyMode: isSingleCompanyMode() },
    };
  }
}
