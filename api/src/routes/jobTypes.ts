import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { db } from '../../db/index'
import { jobTypes } from '../../db/schema'

const jobTypesRoute = new Hono()

// GET /api/job-types
jobTypesRoute.get('/', async (c) => {
  const rows = await db
    .select()
    .from(jobTypes)
    .where(eq(jobTypes.isActive, true))
  return c.json(rows)
})

// POST /api/job-types
jobTypesRoute.post('/', async (c) => {
  const { name, color } = await c.req.json<{ name: string; color: string }>()
  if (!name || !color) return c.json({ error: 'name and color required' }, 400)
  const [row] = await db.insert(jobTypes).values({ name, color }).returning()
  return c.json(row, 201)
})

// PATCH /api/job-types/:id
jobTypesRoute.patch('/:id', async (c) => {
  const id = parseInt(c.req.param('id'))
  const body = await c.req.json<{ name?: string; color?: string }>()
  const updates: Record<string, string> = {}
  if (body.name)  updates.name  = body.name
  if (body.color) updates.color = body.color
  const [row] = await db.update(jobTypes).set(updates).where(eq(jobTypes.id, id)).returning()
  return c.json(row)
})

// DELETE /api/job-types/:id  (soft delete)
jobTypesRoute.delete('/:id', async (c) => {
  const id = parseInt(c.req.param('id'))
  await db.update(jobTypes).set({ isActive: false }).where(eq(jobTypes.id, id))
  return c.json({ success: true })
})

export default jobTypesRoute
