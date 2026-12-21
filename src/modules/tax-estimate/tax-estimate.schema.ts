import { z } from 'zod';

export const listMunicipalitiesForYear = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const estimateMonthlySchema = z.object({
  grossOre: z.number().int().min(0).max(50_000_000_00),
  taxYear: z.number().int().min(2000).max(2100),
  tableNumber: z.number().int().min(29).max(42),
  columnNumber: z.number().int().min(1).max(6).optional(),
});

export type EstimateMonthlyInput = z.infer<typeof estimateMonthlySchema>;
