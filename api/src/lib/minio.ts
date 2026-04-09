import { Client } from 'minio'

export const minioClient = new Client({
  endPoint: process.env.MINIO_ENDPOINT || 'localhost',
  port: parseInt(process.env.MINIO_PORT || '6001'),
  useSSL: false,
  accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
  secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin123',
})

export const BUCKET_NAME = process.env.MINIO_BUCKET || 'geo-tracker'

export async function ensureBucket() {
  const exists = await minioClient.bucketExists(BUCKET_NAME)
  if (!exists) {
    await minioClient.makeBucket(BUCKET_NAME, 'us-east-1')
    console.log(`✅ Created MinIO bucket: ${BUCKET_NAME}`)
  }
}

export async function uploadBuffer(
  key: string,
  buffer: Buffer,
  contentType = 'image/webp'
): Promise<string> {
  await minioClient.putObject(BUCKET_NAME, key, buffer, buffer.length, {
    'Content-Type': contentType,
  })
  return key
}

export async function getObjectStream(key: string) {
  return minioClient.getObject(BUCKET_NAME, key)
}
