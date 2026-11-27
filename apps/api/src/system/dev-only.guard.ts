import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

/** Productionda bu yo'llar umuman yo'qdek 404 qaytaradi. */
@Injectable()
export class DevOnlyGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(): boolean {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') throw new NotFoundException();
    return true;
  }
}
