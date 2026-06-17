import { z } from 'zod';

export const catalogPriceCurrencySchema = z
  .string()
  .length(3)
  .transform((value) => value.toUpperCase())
  .refine((value) => /^[A-Z]{3}$/.test(value), {
    message: 'priceCurrency must be a 3-letter alphabetic currency code',
  });

export const productPriceCurrencySchema = catalogPriceCurrencySchema.default('USD');
export const variantPriceCurrencySchema = catalogPriceCurrencySchema.default('USD');
