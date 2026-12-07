/**
 * Meta'ning rasmiy SDK'si (facebook-nodejs-business-sdk) TypeScript tiplarisiz keladi —
 * Conversions API uchun ishlatiladigan qismi shu yerda tasvirlangan.
 */
declare module 'facebook-nodejs-business-sdk' {
  class UserData {
    setPhones(phones: string[]): this;
    setFirstNames(names: string[]): this;
    setLastNames(names: string[]): this;
    setCountries(countries: string[]): this;
    setClientIpAddress(ip: string): this;
    setClientUserAgent(userAgent: string): this;
    setFbp(fbp: string): this;
    setFbc(fbc: string): this;
    normalize(): Record<string, unknown>;
  }

  class Content {
    setId(id: string): this;
    setQuantity(quantity: number): this;
    setItemPrice(price: number): this;
  }

  class CustomData {
    setValue(value: number): this;
    setCurrency(currency: string): this;
    setContentIds(ids: string[]): this;
    setContents(contents: Content[]): this;
    setContentType(type: string): this;
    setNumItems(count: number): this;
    setOrderId(orderId: string): this;
  }

  class ServerEvent {
    setEventName(name: string): this;
    setEventTime(seconds: number): this;
    setEventId(id: string): this;
    setEventSourceUrl(url: string): this;
    setActionSource(source: string): this;
    setUserData(data: UserData): this;
    setCustomData(data: CustomData): this;
    normalize(): Record<string, unknown>;
  }

  interface HttpServiceInterface {
    executeRequest(url: string, method: string, headers: Record<string, string>, params: Record<string, unknown>): Promise<unknown>;
  }

  class EventRequest {
    constructor(accessToken: string, pixelId: string);
    setEvents(events: ServerEvent[]): this;
    setTestEventCode(code: string): this;
    setHttpService(service: HttpServiceInterface): this;
    execute(): Promise<unknown>;
  }

  class FacebookAdsApi {
    static readonly GRAPH: string;
    static readonly VERSION: string;
  }

  /** `FacebookAdsApi.init()` yoqadi: process'ga uncaughtException tinglovchisi qo'yadi va xato stack'ini Meta'ga yuboradi */
  class CrashReporter {
    static enable(): void;
    static disable(): void;
  }

  const sdk: {
    UserData: typeof UserData;
    Content: typeof Content;
    CustomData: typeof CustomData;
    ServerEvent: typeof ServerEvent;
    EventRequest: typeof EventRequest;
    FacebookAdsApi: typeof FacebookAdsApi;
    CrashReporter: typeof CrashReporter;
  };
  export default sdk;
  export type { Content, CustomData, EventRequest, HttpServiceInterface, ServerEvent, UserData };
}
