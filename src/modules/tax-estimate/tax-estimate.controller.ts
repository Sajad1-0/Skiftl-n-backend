import type { NextFunction, Request, Response } from 'express';

import { AppError } from '../../middleware/error.middleware.js';
import { estimateMonthlySchema, listMunicipalitiesForYear } from './tax-estimate.schema.js';
import { estimateMonthly, listMunicipalities } from './tax-estimate.service.js';

function requiredUser(req: Request): string {
  if (!req.user) throw new AppError(401, 'Inte autentiserad');
  return req.user.userId;
}

export async function listMunicipalitiesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    requiredUser(req);
    const parsed = listMunicipalitiesForYear.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'Ogiltigt år');
    }

    const data = listMunicipalities(parsed.data.year);
    res.status(200).json({
      success: true,
      message: 'Kommuner hämtad',
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function estimateMonthlyController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    requiredUser(req);
    const parsed = estimateMonthlySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(400, 'Ogiltig beräkningförfrågan');
    }

    const data = await estimateMonthly(parsed.data);
    res.status(200).json({
      success: true,
      message: 'Uppskattning klar',
      data,
    });
  } catch (error) {
    next(error);
  }
}
