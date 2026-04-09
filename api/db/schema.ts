import { pgTable, text, serial, doublePrecision, timestamp, boolean, integer } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

export const employees = pgTable('employees', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  department: text('department').notNull().default(''),
  role: text('role').notNull().default('staff'),
  pictureUrl: text('picture_url'),
  createdAt: timestamp('created_at').defaultNow(),
})

export const jobTypes = pgTable('job_types', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  color: text('color').notNull().default('#6B7280'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
})

export const jobs = pgTable('jobs', {
  id: serial('id').primaryKey(),
  employeeId: text('employee_id').notNull().references(() => employees.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('ongoing'), // 'ongoing' | 'completed'
  startedAt: timestamp('started_at').notNull(),
  endedAt: timestamp('ended_at'),
  note: text('note'),
  createdAt: timestamp('created_at').defaultNow(),
})

export const checkIns = pgTable('check_ins', {
  id: serial('id').primaryKey(),
  jobId: integer('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
  jobTypeId: integer('job_type_id').references(() => jobTypes.id), // Nullable for START/END or specific checkpoints
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  imageKey: text('image_key').notNull(),
  note: text('note').default(''),
  type: text('type').notNull(), // 'START' | 'CHECKPOINT' | 'END'
  checkInTime: timestamp('check_in_time').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
})

// ─── Relations ────────────────────────────────────────────────
export const employeesRelations = relations(employees, ({ many }) => ({
  jobs: many(jobs),
}))

export const jobTypesRelations = relations(jobTypes, ({ many }) => ({
  checkIns: many(checkIns),
}))

export const jobsRelations = relations(jobs, ({ one, many }) => ({
  employee: one(employees, { fields: [jobs.employeeId], references: [employees.id] }),
  checkIns: many(checkIns),
}))

export const checkInsRelations = relations(checkIns, ({ one }) => ({
  job: one(jobs, { fields: [checkIns.jobId], references: [jobs.id] }),
  jobType: one(jobTypes, { fields: [checkIns.jobTypeId], references: [jobTypes.id] }),
}))
