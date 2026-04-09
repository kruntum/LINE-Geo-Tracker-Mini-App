import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import jobsRoute    from './routes/jobs'
import jobTypesRoute from './routes/jobTypes'
import employeesRoute from './routes/employees'
import { ensureBucket, getObjectStream } from './lib/minio'

const app = new Hono()

app.use('*', logger())
app.use('*', cors({ origin: '*', allowMethods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowHeaders: ['Content-Type','Authorization'] }))

// Health
app.get('/api/health', (c) => c.json({ ok: true, timestamp: new Date().toISOString() }))

// Image proxy
app.get('/api/image/*', async (c) => {
  const key = c.req.path.replace('/api/image/', '')
  try {
    const stream = await getObjectStream(decodeURIComponent(key))
    const chunks: Buffer[] = []
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    return new Response(Buffer.concat(chunks), {
      headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000' },
    })
  } catch {
    return c.json({ error: 'Image not found' }, 404)
  }
})

app.route('/api/jobs',       jobsRoute)
app.route('/api/job-types',  jobTypesRoute)
app.route('/api/employees',  employeesRoute)

ensureBucket().catch(console.error)

const port = Number(process.env.API_PORT) || 6006
console.log(`🚀 API running on http://localhost:${port}`)

export default { port, fetch: app.fetch }
