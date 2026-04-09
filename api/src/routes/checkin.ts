import { Hono } from 'hono'
import sharp from 'sharp'
import { format } from 'date-fns'
import { db } from '../../db/index'
import { checkIns } from '../../db/schema'
import { uploadBuffer } from '../lib/minio'

const checkin = new Hono()

checkin.post('/', async (c) => {
  try {
    const formData = await c.req.formData()

    const image   = formData.get('image')   as File | null
    const lat     = parseFloat(formData.get('lat')    as string)
    const lng     = parseFloat(formData.get('lng')    as string)
    const userId  = formData.get('userId')  as string | null
    const type    = formData.get('type')    as string | null
    const note    = (formData.get('note')   as string | null) ?? ''

    if (!image || isNaN(lat) || isNaN(lng) || !userId || !type) {
      return c.json({ error: 'Missing required fields' }, 400)
    }

    // Resize & convert to WebP with Sharp
    const raw = Buffer.from(await image.arrayBuffer())
    const processed = await sharp(raw)
      .resize({ width: 1024, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer()

    // Upload to MinIO: uploads/{userId}/{YYYY-MM-DD}/{timestamp}.webp
    const dateStr = format(new Date(), 'yyyy-MM-dd')
    const imageKey = `uploads/${userId}/${dateStr}/${Date.now()}.webp`
    await uploadBuffer(imageKey, processed)

    // Persist to PostgreSQL
    const [record] = await db
      .insert(checkIns)
      .values({ employeeId: userId, lat, lng, imageKey, note, type })
      .returning()

    return c.json({ success: true, id: record.id })
  } catch (err) {
    console.error('check-in error:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

export default checkin
