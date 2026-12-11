import type { NextFunction, Request, Response } from 'express';
import { buildDataExportPdf } from '../../lib/pdf/monthly-report.js';
import { AppError } from '../../middleware/error.middleware.js';
import { clearAuthCookie, setAuthCookie } from '../../lib/auth-cookie.js';
import {
  deleteAccountSchema,
  loginSchema,
  marketingEmailsSchema,
  passwordConfirmSchema,
  registerSchema,
  unsubscribeTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
} from './auth.schema.js';
import {
  deleteAccount,
  exportMyData,
  getCurrentUserById,
  grantHealthConsent,
  loginUser,
  registerUser,
  revokeHealthConsent,
  setMarketingEmailsOptOut,
  unsubscribeMarketingEmailsByToken,
  resetPasswordWithToken,
  requestPasswordReset,
} from './auth.service.js';

function requireUserId(req: Request): string {
  if (!req.user) throw new AppError(401, 'Inte autentiserad');
  return req.user.userId;
}

export async function registerController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsedBody = registerSchema.safeParse(req.body);

    if (!parsedBody.success) {
      const termsIssue = parsedBody.error.issues.find((issue) =>
        issue.path.includes('acceptedTerms'),
      );
      next(new AppError(400, termsIssue?.message ?? 'Ogiltig registreringsdata'));
      return;
    }

    const result = await registerUser(parsedBody.data);

    setAuthCookie(res, result.token);
    res.status(201).json({
      success: true,
      message: 'Användaren skapades',
      data: { user: result.user },
    });
  } catch (error) {
    next(error);
  }
}

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsedBody = loginSchema.safeParse(req.body);

    if (!parsedBody.success) {
      next(new AppError(400, 'Ogiltig inloggningsdata'));
      return;
    }

    const result = await loginUser(parsedBody.data);

    setAuthCookie(res, result.token);
    res.status(200).json({
      success: true,
      message: 'Inloggning lyckades',
      data: { user: result.user },
    });
  } catch (error) {
    next(error);
  }
}

export async function logoutController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    clearAuthCookie(res);
    res.status(200).json({
      success: true,
      message: 'Utloggad',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

export async function getCurrentUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await getCurrentUserById(requireUserId(req));
    res.status(200).json({
      success: true,
      message: 'Nuvarande användare hämtad',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function forgotPasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ange en giltig e-postadress'));
      return;
    }
    await requestPasswordReset(parsed.data);
    res.status(200).json({
      success: true,
      message: 'Om kontot finns skickar vi en länk för att återställa lösenordet',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ogiltig återställningsdata'));
      return;
    }
    await resetPasswordWithToken(parsed.data);
    clearAuthCookie(res); // om någon var inloggad i samma webbläsare
    res.status(200).json({
      success: true,
      message: 'Lösenordet är uppdaterat. Du kan logga in.',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

export async function exportMyDataController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = passwordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ange lösenord för att exportera data'));
      return;
    }
    const data = await exportMyData(requireUserId(req), parsed.data);
    const pdfBytes = await buildDataExportPdf(data);
    const dateKey = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="shiftkit-export-${dateKey}.pdf"`);
    res.status(200).send(Buffer.from(pdfBytes));
  } catch (error) {
    next(error);
  }
}

export async function deleteAccountController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ange lösenord för att radera kontot'));
      return;
    }
    await deleteAccount(requireUserId(req), parsed.data);
    clearAuthCookie(res);
    res.status(200).json({
      success: true,
      message: 'Kontot raderades',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}

export async function grantHealthConsentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const user = await grantHealthConsent(requireUserId(req));
    res.status(200).json({
      success: true,
      message: 'Hälsosamtycke sparat',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function revokeHealthConsentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = passwordConfirmSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ange lösenord för att återkalla samtycke'));
      return;
    }
    const user = await revokeHealthConsent(requireUserId(req), parsed.data);
    res.status(200).json({
      success: true,
      message: 'Hälsosamtycke återkallat',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateMarketingEmailsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = marketingEmailsSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ogiltig marknadsmejl-inställning'));
      return;
    }
    const user = await setMarketingEmailsOptOut(requireUserId(req), parsed.data.optedOut);
    res.status(200).json({
      success: true,
      message: parsed.data.optedOut
        ? 'Avregistrerad från marknadsmejl'
        : 'Marknadsmejl aktiverade igen',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function unsubscribeMarketingEmailsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const parsed = unsubscribeTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError(400, 'Ogiltig avregistreringslänk'));
      return;
    }
    await unsubscribeMarketingEmailsByToken(parsed.data.token);
    res.status(200).json({
      success: true,
      message: 'Du är avregistrerad från marknadsmejl',
      data: null,
    });
  } catch (error) {
    next(error);
  }
}
