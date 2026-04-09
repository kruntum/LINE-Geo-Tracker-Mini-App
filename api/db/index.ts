import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import * as schema from './schema'

const connectionString =
  process.env.DATABASE_URL ||
  'postgresql://geotracker:geotracker_pass@localhost:6432/geotracker'

const queryClient = postgres(connectionString)

export const db = drizzle(queryClient, { schema })
