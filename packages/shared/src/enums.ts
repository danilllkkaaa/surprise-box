export const Role = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  PACKER: 'PACKER',
  VIEWER: 'VIEWER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

export const Gender = {
  M: 'M',
  F: 'F',
  UNI: 'UNI',
} as const;
export type Gender = (typeof Gender)[keyof typeof Gender];

export const AssemblyStatus = {
  DRAFT: 'DRAFT',
  RESERVED: 'RESERVED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type AssemblyStatus = (typeof AssemblyStatus)[keyof typeof AssemblyStatus];

export const CategorySlug = {
  GADGETS: 'gadgets',
  TOYS: 'toys',
  ACCESSORIES: 'accessories',
  COSMETICS: 'cosmetics',
  TOOLS: 'tools',
  JEWELRY: 'jewelry',
} as const;
export type CategorySlug = (typeof CategorySlug)[keyof typeof CategorySlug];

export const CATEGORY_LABELS_RU: Record<CategorySlug, string> = {
  [CategorySlug.GADGETS]: 'Гаджеты и электроника',
  [CategorySlug.TOYS]: 'Игрушки и сувениры',
  [CategorySlug.ACCESSORIES]: 'Аксессуары (унисекс)',
  [CategorySlug.COSMETICS]: 'Косметика и уход',
  [CategorySlug.TOOLS]: 'Инструменты и авто',
  [CategorySlug.JEWELRY]: 'Украшения и бижутерия',
};

export const CancelReason = {
  PACKER_PAUSED: 'PACKER_PAUSED',
  PRODUCT_DEFECT: 'PRODUCT_DEFECT',
  CUSTOMER_DECLINED: 'CUSTOMER_DECLINED',
  WRONG_PICK: 'WRONG_PICK',
  OTHER: 'OTHER',
} as const;
export type CancelReason = (typeof CancelReason)[keyof typeof CancelReason];

export const MissingReason = {
  NOT_FOUND_ON_SHELF: 'NOT_FOUND_ON_SHELF',
  DAMAGED: 'DAMAGED',
  EXPIRED: 'EXPIRED',
  OTHER: 'OTHER',
} as const;
export type MissingReason = (typeof MissingReason)[keyof typeof MissingReason];
