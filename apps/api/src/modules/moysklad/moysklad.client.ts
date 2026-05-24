import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import axios, { AxiosError, AxiosInstance } from 'axios';
import { v4 as uuid } from 'uuid';
import { TokenBucket } from './token-bucket';
import {
  MsListResponse,
  MsProduct,
  MsProductFolder,
  MsStockRow,
  MsCustomerOrderRequest,
  MsCustomerOrderResponse,
} from './moysklad.types';

@Injectable()
export class MoyskladClient {
  private readonly logger = new Logger(MoyskladClient.name);
  private readonly http: AxiosInstance;
  private readonly token = process.env.MOYSKLAD_TOKEN ?? '';
  private readonly baseURL = process.env.MOYSKLAD_BASE_URL ?? 'https://api.moysklad.ru/api/remap/1.2';
  private lastSuccessAt: Date | null = null;

  constructor(private bucket: TokenBucket) {
    this.http = axios.create({
      baseURL: this.baseURL,
      timeout: 30_000,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Accept-Encoding': 'gzip',
        'User-Agent': 'SurpriseBoxManager/1.0',
      },
    });
  }

  isConfigured(): boolean {
    return Boolean(this.token);
  }

  getLastSuccessAt(): Date | null {
    return this.lastSuccessAt;
  }

  private async request<T>(method: 'GET' | 'POST' | 'PUT', url: string, opts: {
    params?: Record<string, unknown>;
    data?: unknown;
    headers?: Record<string, string>;
    attempt?: number;
  } = {}): Promise<T> {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'MS_NOT_CONFIGURED', message: 'МойСклад токен не задан' });
    }
    const attempt = opts.attempt ?? 1;
    await this.bucket.take();
    try {
      const res = await this.http.request<T>({
        method,
        url,
        params: opts.params,
        data: opts.data,
        headers: opts.headers,
      });
      this.lastSuccessAt = new Date();
      return res.data;
    } catch (err) {
      const e = err as AxiosError;
      const status = e.response?.status;
      const retriable = status === 429 || (status !== undefined && status >= 500 && status <= 504) || e.code === 'ECONNRESET' || e.code === 'ETIMEDOUT';
      if (retriable && attempt < 3) {
        const base = 500 * Math.pow(3, attempt - 1);
        const jitter = Math.random() * 200;
        const wait = base + jitter;
        this.logger.warn(`MS ${method} ${url} -> ${status ?? e.code}, retry #${attempt} in ${Math.round(wait)}ms`);
        await new Promise((r) => setTimeout(r, wait));
        return this.request<T>(method, url, { ...opts, attempt: attempt + 1 });
      }
      const body = (e.response?.data as any) ?? e.message;
      this.logger.error(`MS ${method} ${url} failed: ${status} ${JSON.stringify(body).slice(0, 500)}`);
      throw new ServiceUnavailableException({
        code: 'MS_REQUEST_FAILED',
        message: 'Запрос к МойСклад не выполнен',
        details: { status, body },
      });
    }
  }

  // ---- Reads ----

  async listProductFolders(): Promise<MsProductFolder[]> {
    const result: MsProductFolder[] = [];
    let offset = 0;
    const limit = 100;

    while (true) {
      const data = await this.request<MsListResponse<MsProductFolder>>('GET', '/entity/productfolder', {
        params: { limit, offset },
      });
      result.push(...data.rows);
      if (data.rows.length < limit) break;
      offset += limit;
    }
    return result;
  }

  async listProducts(): Promise<MsProduct[]> {
    const result: MsProduct[] = [];
    let offset = 0;
    const limit = 100;

    while (true) {
      const data = await this.request<MsListResponse<MsProduct>>('GET', '/entity/product', {
        params: { limit, offset, expand: 'productFolder', filter: 'archived=false' },
      });
      result.push(...data.rows);
      if (data.rows.length < limit) break;
      offset += limit;
    }
    return result;
  }

  async listStockAll(): Promise<Array<MsStockRow & { productId: string }>> {
    const result: Array<MsStockRow & { productId: string }> = [];
    let offset = 0;
    const limit = 1000;

    while (true) {
      const data = await this.request<MsListResponse<MsStockRow>>('GET', '/report/stock/all', {
        params: { limit, offset },
      });
      for (const row of data.rows) {
        const href = row.meta?.href ?? '';
        const productId = href.split('/').pop()?.split('?')[0] ?? '';
        if (productId) result.push({ ...row, productId });
      }
      if (data.rows.length < limit) break;
      offset += limit;
    }
    return result;
  }

  // ---- Writes ----

  async createCustomerOrder(order: MsCustomerOrderRequest, idempotencyKey: string): Promise<MsCustomerOrderResponse> {
    return this.request<MsCustomerOrderResponse>('POST', '/entity/customerorder', {
      data: order,
      headers: { 'X-Idempotency-Key': idempotencyKey || uuid() },
    });
  }

  // helper for default organization / agent (used by sync seed or settings)
  async findDefaultOrganization(): Promise<{ id: string; href: string } | null> {
    const data = await this.request<MsListResponse<{ id: string; meta: { href: string }; name: string }>>(
      'GET', '/entity/organization', { params: { limit: 1 } },
    );
    if (!data.rows[0]) return null;
    return { id: data.rows[0].id, href: data.rows[0].meta.href };
  }

  async findDefaultCounterparty(): Promise<{ id: string; href: string } | null> {
    const data = await this.request<MsListResponse<{ id: string; meta: { href: string }; name: string }>>(
      'GET', '/entity/counterparty', { params: { limit: 1 } },
    );
    if (!data.rows[0]) return null;
    return { id: data.rows[0].id, href: data.rows[0].meta.href };
  }
}
