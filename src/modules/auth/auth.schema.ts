import { email, z } from 'zod';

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

/** Lösenordsbekräftelse för känsliga åtgärder (radera, export, återkalla hälsosamtycke). */
export const passwordConfirmSchema = z.object({
  password: z.string().min(8).max(72),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).max(72),
});

export const deleteAccountSchema = passwordConfirmSchema;

export const marketingEmailsSchema = z.object({
  optedOut: z.boolean(),
});

export const unsubscribeTokenSchema = z.object({
  token: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
export type PasswordConfirmInput = z.infer<typeof passwordConfirmSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type MarketingEmailsInput = z.infer<typeof marketingEmailsSchema>;
export type UnsubscribeTokenInput = z.infer<typeof unsubscribeTokenSchema>;
