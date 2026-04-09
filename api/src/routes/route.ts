import { Hono } from 'hono'
import { eq, and, gte, lt, asc } from 'drizzle-orm'
import { db } from '../../db/index'
import { checkIns } from '../../db/schema'

const route = new Hono()

// GET /api/route/:userId?date=YYYY-MM-DD
route.get('/:userId', async (c) => {
  try {
    const userId = c.req.param('userId')
    const dateParam = c.req.query('date') // e.g. "2026-04-08"

    let rows

    if (dateParam) {
      const start = new Date(dateParam)
      const end   = new Date(start.getTime() + 86_400_000) // +1 day

      rows = await db
        .select()
        .from(checkIns)
        .where(
          and(
            eq(checkIns.employeeId, userId),
            gte(checkIns.createdAt, start),
            lt(checkIns.createdAt, end)
          )
        )
        .orderBy(asc(checkIns.createdAt))
    } else {
      rows = await db
        .select()
        .from(checkIns)
        .where(eq(checkIns.employeeId, userId))
        .orderBy(asc(checkIns.createdAt))
    }

    return c.json({
      checkIns: rows.map((r) => ({
        ...r,
        imageUrl: `/api/image/${r.imageKey}`,
      })),
    })
  } catch (err) {
    console.error('route error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

export default route
