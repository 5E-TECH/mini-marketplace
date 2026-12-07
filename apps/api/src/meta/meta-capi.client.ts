import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sdk, { type ServerEvent } from 'facebook-nodejs-business-sdk';
import type { Env } from '../config/env.js';
import { GraphHttpService } from './meta-graph.http.js';

/**
 * SDK'ning `EventRequest` konstruktori `FacebookAdsApi.init()` ni chaqiradi, u esa CrashReporter'ni yoqadi:
 * butun process'ga `uncaughtException` tinglovchisi qo'yadi va SDK ishtirokidagi xato stack'ini Meta'ga yuboradi.
 * Bizga kerak emas (xatolar o'zimizda, tozalangan holda loglanadi) — umuman yoqilmasin.
 */
sdk.CrashReporter.enable = () => undefined;

export interface CapiSendResult {
  eventsReceived: number | null;
  traceId: string | null;
}

/** Conversions API'ga yuborish — Meta'ning rasmiy SDK'si orqali (EventRequest), o'z HTTP xizmatimiz bilan */
@Injectable()
export class MetaCapiClient {
  private readonly http: GraphHttpService;

  constructor(config: ConfigService<Env, true>) {
    this.http = new GraphHttpService(config.get('META_GRAPH_URL', { infer: true }));
  }

  async send(pixelId: string, token: string, events: ServerEvent[], testEventCode?: string | null): Promise<CapiSendResult> {
    const request = new sdk.EventRequest(token, pixelId).setEvents(events).setHttpService(this.http);
    if (testEventCode) request.setTestEventCode(testEventCode);
    const response = (await request.execute()) as { events_received?: number; fbtrace_id?: string };
    return { eventsReceived: response.events_received ?? null, traceId: response.fbtrace_id ?? null };
  }
}
