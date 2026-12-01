import { z } from 'zod';

export const registerSchema = z.object({
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100).optional(),
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(72),
  acceptedTerms: z.literal(true, {
    error: 'Du måste godkänna villkoren och ha tagit del av integritetspolicyn',
  }),
});

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(8).max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
