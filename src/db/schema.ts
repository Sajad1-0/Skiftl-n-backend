import { relations } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// users
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  firstName: varchar('first_name', { length: 100 }).notNull(),
  lastName: varchar('last_name', { length: 100 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  passwordResetTokenHash: text('password_reset_token_hash'),
  passwordResetExpiresAt: timestamp('password_reset_expires_at', {
    withTimezone: true,
    mode: 'date',
  }),
  /** Ökas vid lösenordsbyte — JWT med äldre version avvisas. */
  sessionVersion: integer('session_version').notNull().default(0),
  isPremium: boolean('is_premium').notNull().default(false),
  // Belopp i öre (heltal). Nettolön per månad.
  monthlySalaryGoal: integer('monthly_salary_goal'),
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
  stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }),
  stripeSubscriptionStatus: varchar('stripe_subscription_status', { length: 64 }),
  acceptedTermsAt: timestamp('accepted_terms_at', { withTimezone: true, mode: 'date' }),
  termsVersion: varchar('terms_version', { length: 32 }),
  healthConsentAt: timestamp('health_consent_at', { withTimezone: true, mode: 'date' }),
  /** null = får marknadsmejl (beta/påminnelse); satt = avregistrerad */
  marketingEmailsOptOutAt: timestamp('marketing_emails_opt_out_at', {
    withTimezone: true,
    mode: 'date',
  }),
  /** Resend-ID:n för schemalagda marknadsmejl (avbryts vid opt-out) */
  scheduledMarketingEmailIds: jsonb('scheduled_marketing_email_ids').$type<string[] | null>(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// Kollektivavtal
export const collectiveAgreements = pgTable('collective_agreements', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

export const collectiveAgreementVersions = pgTable(
  'collective_agreement_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agreementId: uuid('agreement_id')
      .notNull()
      .references(() => collectiveAgreements.id, { onDelete: 'cascade' }),
    label: varchar('label', { length: 100 }).notNull(), // t.ex. "2026"
    effectiveFrom: timestamp('effective_from', { withTimezone: true, mode: 'date' }).notNull(),
    effectiveTo: timestamp('effective_to', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('cav_agreement_id_idx').on(table.agreementId),
    index('cav_effective_from_idx').on(table.agreementId, table.effectiveFrom),
  ],
);

/**
 * OB-regel under en avtalsversion.
 * Tider i lokal "klocktid" (Europe/Stockholm i Fas 13).
 * Om endTime <= startTime ⇒ fönstret går över midnatt (t.ex. 20:00–06:00).
 * Heldag: startTime === endTime === 00:00:00.
 *
 * dayKind:
 *  - weekday  = mån–fre (som inte är helgdag)
 *  - saturday
 *  - sunday
 *  - holiday           = röd dag (public_holidays)
 *  - dayBeforeHoliday  = afton (public_day_before_holidays)
 *  - all               = alla dagar (använd sparsamt)
 */
export const obRules = pgTable(
  'ob_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => collectiveAgreementVersions.id, { onDelete: 'cascade' }),
    dayKind: varchar('day_kind', { length: 16 }).notNull(),
    startTime: time('start_time').notNull(),
    endTime: time('end_time').notNull(),
    // Tilläg i procent av timlön, t.ex. 70.00 = +70%
    obPercent: numeric('ob_percent', { precision: 5, scale: 2 }).notNull(),
    // Högre vinner vid överlap
    priority: smallint('priority').notNull().default(0),
    label: varchar('label', { length: 100 }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('ob_rules_version_id_idx').on(table.versionId)],
);

export const publicHolidays = pgTable(
  'public_holidays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Kalenderdatum i Sverige (ingen tidzon)
    holidayDate: date('holiday_date', { mode: 'string' }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    region: varchar('region', { length: 64 }).notNull().default('SE'),
  },
  (table) => [uniqueIndex('public_holiday_date_region_uidx').on(table.holidayDate, table.region)],
);
/** Afton-dagar (dagen före helgdag) — separat lista; kan senare härledas från public_holidays. */
export const publicDayBeforeHolidays = pgTable(
  'public_day_before_holidays',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dayBeforeHolidayDate: date('day_before_holiday_date', { mode: 'string' }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    region: varchar('region', { length: 64 }).notNull().default('SE'),
  },
  (table) => [
    uniqueIndex('public_day_before_holiday_date_region_uidx').on(
      table.dayBeforeHolidayDate,
      table.region,
    ),
  ],
);

// job_profiles
export const jobProfiles = pgTable(
  'job_profiles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    // Timlön i öre per timme (brutto)
    hourlyWage: integer('hourly_wage').notNull(),
    // tex. 30.00 = 30%; null = ingen schablon (Premium använder tabell)
    taxRate: numeric('tax_rate', { precision: 5, scale: 2 }),
    employerName: varchar('employer_name', { length: 200 }),
    isPrimary: boolean('is_primary').notNull().default(false),
    /** null = aktiv; satt = arkiverad (räknas inte mot free/premium-cap) */
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
    // null = Ingen OB (bara grundlön)
    collectiveAgreementId: uuid('collective_agreement_id').references(
      () => collectiveAgreements.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('job_profiles_user_id_idx').on(table.userId),
    index('job_profiles_agreement_id_idx').on(table.collectiveAgreementId),
  ],
);

// Shifts
export const shifts = pgTable(
  'shifts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    jobProfileId: uuid('job_profile_id')
      .notNull()
      .references(() => jobProfiles.id, { onDelete: 'cascade' }),
    startAt: timestamp('start_at', { withTimezone: true, mode: 'date' }).notNull(),
    endAt: timestamp('end_at', { withTimezone: true, mode: 'date' }).notNull(),
    breakMinutes: integer('break_minutes').notNull().default(0),
    /** Premium: exakta rastintervall. Free/legacy: null. break_minutes är alltid den härledda summan. */
    breakIntervals: jsonb('break_intervals').$type<Array<{
      startAt: string;
      endAt: string;
    }> | null>(),
    notes: text('notes'),
    // SnapShot: vilken avtalsversion som användas vid beräkning
    agreementVersionId: uuid('agreement_version_id').references(
      () => collectiveAgreementVersions.id,
      { onDelete: 'set null' },
    ),
    // Grundlön utan OB (öre).
    baseOre: integer('base_ore'),
    obOre: integer('ob_ore'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('shifts_user_id_idx').on(table.userId),
    index('shifts_job_profile_id_idx').on(table.jobProfileId),
    index('shifts_user_id_start_at_idx').on(table.userId, table.startAt),
  ],
);

/**
 * Skatteverkets skattetabell (månadslön).
 * Belopp i öre. dayType "30B" = kronorskatt; "30%" = procent (höga inkomster).
 */
export const taxTableBrackets = pgTable(
  'tax_table_brackets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    year: smallint('year').notNull(),
    dayType: varchar('day_type', { length: 8 }).notNull(), // '30B' | '30%'
    tableNumber: smallint('table_number').notNull(),
    incomeFromOre: integer('income_from_ore').notNull(),
    incomeToOre: integer('income_to_ore').notNull(),
    /** true = kolumnvärden är procent (30%), false = skatt i öre (30B) */
    taxIsPercent: boolean('tax_is_percent').notNull().default(false),
    taxCol1: integer('tax_col_1').notNull(),
    taxCol2: integer('tax_col_2').notNull(),
    taxCol3: integer('tax_col_3').notNull(),
    taxCol4: integer('tax_col_4').notNull(),
    taxCol5: integer('tax_col_5').notNull(),
    taxCol6: integer('tax_col_6').notNull(),
  },
  (table) => [
    index('tax_brackets_lookup_idx').on(
      table.year,
      table.dayType,
      table.tableNumber,
      table.incomeFromOre,
    ),
    uniqueIndex('tax_brackets_range_uidx').on(
      table.year,
      table.dayType,
      table.tableNumber,
      table.incomeFromOre,
      table.incomeToOre,
    ),
  ],
);

export const userTaxSettings = pgTable('user_tax_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  taxYear: smallint('tax_year').notNull(),
  tableNumber: smallint('table_number').notNull(),
  columnNumber: smallint('column_number').notNull().default(1),
  dayType: varchar('day_type', { length: 8 }).notNull().default('30B'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const sickLeavePeriods = pgTable(
  'sick_leave_periods',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    jobProfileId: uuid('job_profile_id')
      .notNull()
      .references(() => jobProfiles.id, { onDelete: 'cascade' }),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('sick_leave_user_id_idx').on(table.userId),
    index('sick_leave_user_start_idx').on(table.userId, table.startDate),
  ],
);

// Relations (För Drizzle queries med .with())
export const usersRelations = relations(users, ({ many, one }) => ({
  jobProfiles: many(jobProfiles),
  shifts: many(shifts),
  taxSettings: one(userTaxSettings, {
    fields: [users.id],
    references: [userTaxSettings.userId],
  }),
  sickLeavePeriods: many(sickLeavePeriods),
}));

export const collectiveAgreementsRelations = relations(collectiveAgreements, ({ many }) => ({
  versions: many(collectiveAgreementVersions),
  jobProfiles: many(jobProfiles),
}));

export const collectiveAgreementVersionsRelations = relations(
  collectiveAgreementVersions,
  ({ one, many }) => ({
    agreement: one(collectiveAgreements, {
      fields: [collectiveAgreementVersions.agreementId],
      references: [collectiveAgreements.id],
    }),
    obRules: many(obRules),
    shifts: many(shifts),
  }),
);

export const obRulesRelations = relations(obRules, ({ one }) => ({
  version: one(collectiveAgreementVersions, {
    fields: [obRules.versionId],
    references: [collectiveAgreementVersions.id],
  }),
}));

export const jobProfilesRelations = relations(jobProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [jobProfiles.userId],
    references: [users.id],
  }),
  collectiveAgreement: one(collectiveAgreements, {
    fields: [jobProfiles.collectiveAgreementId],
    references: [collectiveAgreements.id],
  }),
  shifts: many(shifts),
  sickLeavePeriods: many(sickLeavePeriods),
}));

export const shiftsRelations = relations(shifts, ({ one }) => ({
  user: one(users, {
    fields: [shifts.userId],
    references: [users.id],
  }),
  jobProfile: one(jobProfiles, {
    fields: [shifts.jobProfileId],
    references: [jobProfiles.id],
  }),
  agreementVersion: one(collectiveAgreementVersions, {
    fields: [shifts.agreementVersionId],
    references: [collectiveAgreementVersions.id],
  }),
}));

export const userTaxSettingsRelations = relations(userTaxSettings, ({ one }) => ({
  user: one(users, {
    fields: [userTaxSettings.userId],
    references: [users.id],
  }),
}));

export const sickLeavePeriodsRelations = relations(sickLeavePeriods, ({ one }) => ({
  user: one(users, {
    fields: [sickLeavePeriods.userId],
    references: [users.id],
  }),
  jobProfile: one(jobProfiles, {
    fields: [sickLeavePeriods.jobProfileId],
    references: [jobProfiles.id],
  }),
}));
// Infererade TypeScript-typer
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type JobProfile = typeof jobProfiles.$inferSelect;
export type NewJobProfile = typeof jobProfiles.$inferInsert;

export type Shift = typeof shifts.$inferSelect;
export type NewShift = typeof shifts.$inferInsert;

export type CollectiveAgreement = typeof collectiveAgreements.$inferSelect;
export type ObRule = typeof obRules.$inferSelect;

export type TaxTableBracket = typeof taxTableBrackets.$inferSelect;

export type UserTaxSettings = typeof userTaxSettings.$inferSelect;

export type SickLeavePeriod = typeof sickLeavePeriods.$inferSelect;
