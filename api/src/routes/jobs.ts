import { Hono } from 'hono'
import { eq, and, gte, lt, asc } from 'drizzle-orm'
import sharp from 'sharp'
import { format } from 'date-fns'
import { db } from '../../db/index'
import { jobs, checkIns, jobTypes, employees } from '../../db/schema'
import { uploadBuffer } from '../lib/minio'

const jobsRoute = new Hono()

async function processAndUpload(image: File, userId: string): Promise<string> {
  const raw = Buffer.from(await image.arrayBuffer())
  const processed = await sharp(raw).resize({ width: 1024, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer()
  const dateStr = format(new Date(), 'yyyy-MM-dd')
  const key = `uploads/${userId}/${dateStr}/${Date.now()}.webp`
  await uploadBuffer(key, processed)
  return key
}

// Helper to fetch full points
async function getJobCheckIns(jobId: number) {
  const points = await db
    .select({ ci: checkIns, jobType: jobTypes })
    .from(checkIns)
    .leftJoin(jobTypes, eq(checkIns.jobTypeId, jobTypes.id))
    .where(eq(checkIns.jobId, jobId))
    .orderBy(asc(checkIns.checkInTime))

  return points.map(p => ({
    ...p.ci,
    jobType: p.jobType,
    imageUrl: `/api/image/${p.ci.imageKey}`,
  }))
}

// GET /api/jobs/active
jobsRoute.get('/active', async (c) => {
  const userId = c.req.query('userId')
  if (!userId) return c.json({ error: 'userId required' }, 400)

  const rows = await db.select().from(jobs).where(and(eq(jobs.employeeId, userId), eq(jobs.status, 'ongoing')))
  if (rows.length === 0) return c.json(null)

  const job = rows[0]
  const fullCheckIns = await getJobCheckIns(job.id)
  return c.json({ ...job, checkIns: fullCheckIns })
})

// GET /api/jobs
jobsRoute.get('/', async (c) => {
  const employeeId = c.req.query('employeeId')
  const date = c.req.query('date')
  if (!employeeId) return c.json({ error: 'employeeId required' }, 400)

  const conditions = []
  if (employeeId !== 'ALL') {
    conditions.push(eq(jobs.employeeId, employeeId))
  }
  if (date) {
    const start = new Date(date)
    const end = new Date(start.getTime() + 86_400_000)
    conditions.push(gte(jobs.startedAt, start), lt(jobs.startedAt, end))
  }

  const rows = await db
    .select({ job: jobs, employee: employees })
    .from(jobs)
    .leftJoin(employees, eq(jobs.employeeId, employees.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(jobs.startedAt))

  const result = await Promise.all(
    rows.map(async (row) => {
      const fullCheckIns = await getJobCheckIns(row.job.id)
      return { ...row.job, employee: row.employee, checkIns: fullCheckIns }
    })
  )
  return c.json(result)
})

// GET /api/jobs/report
jobsRoute.get('/report', async (c) => {
  const startDateStr = c.req.query('startDate')
  const endDateStr = c.req.query('endDate')
  
  if (!startDateStr || !endDateStr) return c.json({ error: 'startDate and endDate required' }, 400)

  const start = new Date(startDateStr)
  const end = new Date(endDateStr)
  // Inclusive of the entire end date
  end.setHours(23, 59, 59, 999)

  const rows = await db
    .select({ job: jobs, employee: employees })
    .from(jobs)
    .leftJoin(employees, eq(jobs.employeeId, employees.id))
    .where(and(gte(jobs.startedAt, start), lt(jobs.startedAt, end)))
    .orderBy(asc(jobs.startedAt))

  const result = await Promise.all(
    rows.map(async (row) => {
      const fullCheckIns = await getJobCheckIns(row.job.id)
      return { ...row.job, employee: row.employee, checkIns: fullCheckIns }
    })
  )
  return c.json(result)
})

// POST /api/jobs/start
jobsRoute.post('/start', async (c) => {
  try {
    const form = await c.req.formData()
    const image      = form.get('image') as File | null
    const userId     = form.get('userId') as string
    const lat        = parseFloat(form.get('lat') as string)
    const lng        = parseFloat(form.get('lng') as string)
    const note       = (form.get('note') as string) || ''
    const timeStr    = form.get('checkInTime') as string | null

    if (!image || !userId || isNaN(lat) || isNaN(lng)) return c.json({ error: 'Missing req fields' }, 400)

    const ongoing = await db.select().from(jobs).where(and(eq(jobs.employeeId, userId), eq(jobs.status, 'ongoing')))
    if (ongoing.length > 0) return c.json({ error: 'ONGOING_JOB_EXISTS' }, 409)

    const time = timeStr ? new Date(timeStr) : new Date()
    const imageKey = await processAndUpload(image, userId)

    const [job] = await db.insert(jobs).values({
      employeeId: userId, status: 'ongoing', startedAt: time, note,
    }).returning()

    const [checkIn] = await db.insert(checkIns).values({
      jobId: job.id, lat, lng, imageKey, note, type: 'START', checkInTime: time,
    }).returning()

    return c.json({ success: true, job, checkIn })
  } catch (err) {
    console.error(err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// POST /api/jobs/force-end
jobsRoute.post('/force-end', async (c) => {
  // same logic
  try {
    const { userId, endedAt } = await c.req.json<{ userId: string; endedAt: string }>()
    const endTime = new Date(endedAt)
    if (endTime > new Date()) return c.json({ error: 'END_TIME_IN_FUTURE' }, 400)
    const ongoing = await db.select().from(jobs).where(and(eq(jobs.employeeId, userId), eq(jobs.status, 'ongoing')))
    if (ongoing.length === 0) return c.json({ error: 'No ongoing job' }, 404)

    const job = ongoing[0]
    if (endTime <= job.startedAt) return c.json({ error: 'END_BEFORE_START' }, 400)

    await db.update(jobs).set({ status: 'completed', endedAt: endTime }).where(eq(jobs.id, job.id))
    return c.json({ success: true })
  } catch (err) {
    console.error(err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// POST /api/jobs/:id/checkpoint
jobsRoute.post('/:id/checkpoint', async (c) => {
  try {
    const jobId = parseInt(c.req.param('id'))
    const form  = await c.req.formData()
    const image     = form.get('image') as File | null
    const userId    = form.get('userId') as string
    const jobTypeIdStr = form.get('jobTypeId') as string | null
    const jobTypeId = jobTypeIdStr ? parseInt(jobTypeIdStr) : null
    const lat       = parseFloat(form.get('lat') as string)
    const lng       = parseFloat(form.get('lng') as string)
    const note      = (form.get('note') as string) || ''
    const timeStr   = form.get('checkInTime') as string | null

    if (!image || isNaN(lat) || isNaN(lng)) return c.json({ error: 'Missing fields' }, 400)

    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId))
    if (!job || job.status !== 'ongoing') return c.json({ error: 'Job not active' }, 404)

    const time = timeStr ? new Date(timeStr) : new Date()
    const imageKey = await processAndUpload(image, userId)

    const [checkIn] = await db.insert(checkIns).values({
      jobId, jobTypeId, lat, lng, imageKey, note, type: 'CHECKPOINT', checkInTime: time,
    }).returning()

    return c.json({ success: true, checkIn })
  } catch (err) {
    console.error(err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// POST /api/jobs/:id/end
jobsRoute.post('/:id/end', async (c) => {
  try {
    const jobId = parseInt(c.req.param('id'))
    const form  = await c.req.formData()
    const image   = form.get('image') as File | null
    const userId  = form.get('userId') as string
    const lat     = parseFloat(form.get('lat') as string)
    const lng     = parseFloat(form.get('lng') as string)
    const note    = (form.get('note') as string) || ''
    const timeStr = form.get('checkInTime') as string | null

    if (!image || isNaN(lat) || isNaN(lng)) return c.json({ error: 'Missing fields' }, 400)

    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId))
    if (!job || job.status !== 'ongoing') return c.json({ error: 'Job not active' }, 404)

    const time = timeStr ? new Date(timeStr) : new Date()
    const imageKey = await processAndUpload(image, userId)

    const [checkIn] = await db.insert(checkIns).values({
      jobId, lat, lng, imageKey, note, type: 'END', checkInTime: time,
    }).returning()

    await db.update(jobs).set({ status: 'completed', endedAt: time }).where(eq(jobs.id, jobId))

    return c.json({ success: true, checkIn })
  } catch (err) {
    console.error(err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

export default jobsRoute
