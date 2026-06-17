export const STOREFRONT_COMMISSION_FILTER = [
  "and(type.eq.credit,source.eq.storefront)",
  "and(type.eq.credit,reference.ilike.SF_COMM_%)",
  "and(type.eq.credit,reference.ilike.SF_ADMIN_COMM_%)",
  "and(type.eq.credit,reference.ilike.SF_GP_COMM_%)",
  "and(type.eq.commission,reference.ilike.SF_COMM_%)",
  "and(type.eq.commission,reference.ilike.SF_ADMIN_COMM_%)",
  "and(type.eq.commission,reference.ilike.SF_GP_COMM_%)",
].join(",");

export const ALL_COMMISSION_FILTER = [
  STOREFRONT_COMMISSION_FILTER,
  "and(type.eq.credit,reference.ilike.COMM_%)",
  "and(type.eq.commission,reference.ilike.COMM_%)",
].join(",");