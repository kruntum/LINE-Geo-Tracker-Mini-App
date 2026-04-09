import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { db } from '../../db/index'
import { employees } from '../../db/schema'

const employeesRoute = new Hono()

// POST /api/employees — upsert on LIFF login
employeesRoute.post('/', async (c) => {
  try {
    const { id, name, department, role, pictureUrl } = await c.req.json<{
      id: string
      name: string
      department?: string
      role?: string
      pictureUrl?: string
    }>()

    if (!id || !name) {
      return c.json({ error: 'id and name are required' }, 400)
    }

    const existing = await db.select().from(employees).where(eq(employees.id, id))
    let finalRole = role ?? 'staff'
    
    if (existing.length > 0) {
      finalRole = role ?? existing[0].role
    }

    // Failsafe: If no admin exists in the entire database at all, this user becomes admin.
    if (finalRole !== 'admin') {
      const anyAdmin = await db.select({ id: employees.id }).from(employees).where(eq(employees.role, 'admin')).limit(1)
      if (anyAdmin.length === 0) {
        finalRole = 'admin'
      }
    }

    const [upserted] = await db
      .insert(employees)
      .values({
        id,
        name,
        department: department ?? '',
        role: finalRole,
        pictureUrl: pictureUrl ?? null,
      })
      .onConflictDoUpdate({
        target: employees.id,
        set: { name, pictureUrl: pictureUrl ?? null, role: finalRole },
      })
      .returning()

    return c.json(upserted)
  } catch (err) {
    console.error('employees upsert error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// GET /api/employees — list all (for admin dashboard dropdown)
employeesRoute.get('/', async (c) => {
  try {
    const rows = await db.select().from(employees)
    return c.json(rows)
  } catch (err) {
    console.error('employees list error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// GET /api/employees/:id
employeesRoute.get('/:id', async (c) => {
  try {
    const id = c.req.param('id')
    const [employee] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, id))

    if (!employee) return c.json({ error: 'Not found' }, 404)
    return c.json(employee)
  } catch (err) {
    console.error('employee get error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// PATCH /api/employees/:id/role
employeesRoute.patch('/:id/role', async (c) => {
  try {
    const id = c.req.param('id')
    const { role } = await c.req.json<{ role: string }>()
    if (!['admin', 'staff'].includes(role)) {
      return c.json({ error: 'Invalid role' }, 400)
    }

    const [updated] = await db
      .update(employees)
      .set({ role })
      .where(eq(employees.id, id))
      .returning()

    if (!updated) return c.json({ error: 'Not found' }, 404)
    return c.json(updated)
  } catch (err) {
    console.error('employee update role error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

export default employeesRoute
