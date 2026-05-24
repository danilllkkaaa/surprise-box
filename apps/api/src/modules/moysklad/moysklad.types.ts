export interface MsMeta {
  href: string;
  type: string;
  mediaType?: string;
}

export interface MsRef {
  meta: MsMeta;
}

export interface MsProduct {
  id: string;
  name: string;
  archived?: boolean;
  productFolder?: { meta: MsMeta };
  buyPrice?: { value: number; currency?: MsRef };
  salePrices?: Array<{ value: number; priceType?: MsRef }>;
  images?: { meta: { size?: number } };
  barcodes?: Array<{ ean13?: string; ean8?: string; upc?: string; code128?: string }>;
  updated?: string;
}

export interface MsProductFolder {
  id: string;
  name: string;
  pathName?: string;
  archived?: boolean;
}

export interface MsStockRow {
  meta?: MsMeta;
  name?: string;
  code?: string;
  externalCode?: string;
  article?: string;
  price?: number;
  salePrice?: number;
  quantity: number;
  // for /report/stock/all rows are products themselves, with stock fields
  product?: { meta: MsMeta };
  // unique id of the product in МойСклад
  // when querying /report/stock/all, item links to product via meta.href ending in /entity/product/{id}
}

export interface MsCustomerOrderPosition {
  quantity: number;
  price: number;
  assortment: { meta: MsMeta };
}

export interface MsCustomerOrderRequest {
  name?: string;
  organization: MsRef;
  agent: MsRef;
  positions: MsCustomerOrderPosition[];
  description?: string;
}

export interface MsCustomerOrderResponse {
  id: string;
  name: string;
  moment: string;
}

export interface MsListResponse<T> {
  context?: unknown;
  meta: { size: number; limit: number; offset: number };
  rows: T[];
}
