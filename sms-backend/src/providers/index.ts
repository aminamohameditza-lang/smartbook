import { SmsProvider } from './types.js';
import { BeemProvider } from './beemProvider.js';
import { NextSmsProvider } from './nextSmsProvider.js';
import { AfricasTalkingProvider } from './africasTalkingProvider.js';
import { GenericProvider } from './genericProvider.js';
import { MockProvider } from './mockProvider.js';
import { config } from '../config.js';
import { logger } from '../services/logger.js';

export function getSmsProvider(): SmsProvider {
  switch (config.provider) {
    case 'beem':
      return new BeemProvider();
    case 'nextsms':
      return new NextSmsProvider();
    case 'africastalking':
      return new AfricasTalkingProvider();
    case 'generic':
      return new GenericProvider();
    case 'mock':
    default:
      if (config.provider !== 'mock') {
        logger.warn(`Unknown provider "${config.provider}", falling back to Mock provider.`);
      }
      return new MockProvider();
  }
}
