import { and, desc, eq, gte, isNull, lte, or } from 'drizzle-orm';

import { db } from '../../db/index.js';
import {
  collectiveAgreementVersions,
  obRules,
  publicDayBeforeHolidays,
  publicHolidays,
} from '../../db/schema.js';
import type { DayKind, ObRuleInput } from './types.js';

export interface ObPayContext {
  agreementVersionId: string;
  rules: ObRuleInput[];
  holiday: Set<string>;
  dayBeforeHolidays: Set<string>;
}

interface HolidayCalendarCache {
  holiday: Set<string>;
  dayBeforeHolidays: Set<string>;
}

const holidayCache: { current: HolidayCalendarCache | null } = { current: null };
const rulesCache = new Map<string, ObRuleInput[]>();

function asDayKind(value: string): DayKind {
  const allowed: DayKind[] = [
    'weekday',
    'saturday',
    'sunday',
    'holiday',
    'dayBeforeHoliday',
    'all',
  ];

  if (!allowed.includes(value as DayKind)) {
    throw new Error(`Okänd dayKind i OB-regel: ${value}`);
  }

  return value as DayKind;
}

function copyRules(rules: ObRuleInput[]): ObRuleInput[] {
  return rules.map((rule) => ({ ...rule }));
}

function copyHolidayCalendar(calendar: HolidayCalendarCache): HolidayCalendarCache {
  return {
    holiday: new Set(calendar.holiday),
    dayBeforeHolidays: new Set(calendar.dayBeforeHolidays),
  };
}

export function clearObContextCache(): void {
  holidayCache.current = null;
  rulesCache.clear();
}

async function loadHolidayCalendar(): Promise<HolidayCalendarCache> {
  if (holidayCache.current) {
    return copyHolidayCalendar(holidayCache.current);
  }

  const holidayRows = await db.select({ d: publicHolidays.holidayDate }).from(publicHolidays);
  const aftonRows = await db
    .select({ d: publicDayBeforeHolidays.dayBeforeHolidayDate })
    .from(publicDayBeforeHolidays);

  const loaded: HolidayCalendarCache = {
    holiday: new Set(holidayRows.map((h) => h.d)),
    dayBeforeHolidays: new Set(aftonRows.map((a) => a.d)),
  };

  // Tom kalender cachas inte: första request före seed får inte låsa fast 0 helgdagar.
  if (loaded.holiday.size > 0) {
    holidayCache.current = loaded;
  }

  return copyHolidayCalendar(loaded);
}

async function loadRulesForVersion(versionId: string): Promise<ObRuleInput[]> {
  const hit = rulesCache.get(versionId);
  if (hit) return copyRules(hit);

  const ruleRows = await db.select().from(obRules).where(eq(obRules.versionId, versionId));

  const rules: ObRuleInput[] = ruleRows.map((r) => ({
    dayKind: asDayKind(r.dayKind),
    startTime: String(r.startTime),
    endTime: String(r.endTime),
    obPercent: Number(r.obPercent),
    priority: r.priority,
    label: r.label,
  }));

  // Tom regellista cachas inte — seed av avtal i annan process ska synas utan omstart.
  if (rules.length > 0) {
    rulesCache.set(versionId, rules);
  }

  return copyRules(rules);
}

/** Hitta version som gäller för `at` (passets start). */
export async function findEffectiveVersion(
  agreementId: string,
  at: Date,
): Promise<{ id: string } | null> {
  const rows = await db
    .select({
      id: collectiveAgreementVersions.id,
      effectiveFrom: collectiveAgreementVersions.effectiveFrom,
      effectiveTo: collectiveAgreementVersions.effectiveTo,
    })
    .from(collectiveAgreementVersions)
    .where(
      and(
        eq(collectiveAgreementVersions.agreementId, agreementId),
        lte(collectiveAgreementVersions.effectiveFrom, at),
        or(
          isNull(collectiveAgreementVersions.effectiveTo),
          gte(collectiveAgreementVersions.effectiveTo, at),
        ),
      ),
    )
    .orderBy(desc(collectiveAgreementVersions.effectiveFrom))
    .limit(1);

  return rows[0] ?? null;
}

export async function loadObPayContext(
  agreementId: string,
  at: Date,
): Promise<ObPayContext | null> {
  const version = await findEffectiveVersion(agreementId, at);
  if (!version) return null;

  const [rules, calendar] = await Promise.all([
    loadRulesForVersion(version.id),
    loadHolidayCalendar(),
  ]);

  return {
    agreementVersionId: version.id,
    rules,
    holiday: calendar.holiday,
    dayBeforeHolidays: calendar.dayBeforeHolidays,
  };
}
