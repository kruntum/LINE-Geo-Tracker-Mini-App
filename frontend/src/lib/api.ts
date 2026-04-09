const BASE = ''

// ── Timeout wrapper สำหรับรองรับเน็ตช้า ─────────────────────────
// fetch ปกติไม่มี timeout เลย → ถ้าเน็ตช้ามาก จะค้างไม่มีกำหนด
// ค่า default: 60 วินาที สำหรับการ upload รูปภาพ
async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 60_000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const r = await fetch(url, { ...options, signal: controller.signal })
    return r
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw new Error(`การเชื่อมต่อหมดเวลา (${timeoutMs / 1000} วินาที) กรุณาตรวจสอบสัญญาณอินเตอร์เน็ต`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export interface JobType {
  id: number
  name: string
  color: string
  isActive: boolean
  createdAt: string
}

export interface CheckIn {
  id: number
  jobId: number
  jobTypeId: number | null
  jobType: JobType | null
  lat: number
  lng: number
  imageKey: string
  imageUrl: string
  note: string | null
  type: 'START' | 'CHECKPOINT' | 'END'
  checkInTime: string
  createdAt: string
}

export interface Job {
  id: number
  employeeId: string
  employee?: Employee
  status: 'ongoing' | 'completed'
  startedAt: string
  endedAt: string | null
  note: string | null
  checkIns: CheckIn[]
  createdAt: string
}

export interface Employee {
  id: string
  name: string
  department: string
  role: string
  pictureUrl: string | null
  createdAt: string
}

export const api = {
  // Job Types
  async listJobTypes(): Promise<JobType[]> {
    const r = await fetch(`${BASE}/api/job-types`)
    if (!r.ok) throw new Error('Failed to fetch job types')
    return r.json()
  },
  async createJobType(name: string, color: string): Promise<JobType> {
    const r = await fetch(`${BASE}/api/job-types`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, color }) })
    if (!r.ok) throw new Error('Failed to create job type')
    return r.json()
  },
  async updateJobType(id: number, data: { name?: string; color?: string }): Promise<JobType> {
    const r = await fetch(`${BASE}/api/job-types/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    if (!r.ok) throw new Error('Failed to update job type')
    return r.json()
  },
  async deleteJobType(id: number): Promise<void> {
    await fetch(`${BASE}/api/job-types/${id}`, { method: 'DELETE' })
  },

  // Employees
  async upsertEmployee(data: { id: string; name: string; pictureUrl?: string; department?: string }): Promise<Employee> {
    const r = await fetch(`${BASE}/api/employees`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    if (!r.ok) throw new Error('Failed to upsert employee')
    return r.json()
  },
  async updateEmployeeRole(id: string, role: string): Promise<Employee> {
    const r = await fetch(`${BASE}/api/employees/${id}/role`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }) })
    if (!r.ok) throw new Error('Failed to update employee role')
    return r.json()
  },
  async listEmployees(): Promise<Employee[]> {
    const r = await fetch(`${BASE}/api/employees`)
    if (!r.ok) throw new Error('Failed to fetch employees')
    return r.json()
  },

  // Jobs
  async getActiveJob(userId: string): Promise<Job | null> {
    const r = await fetch(`${BASE}/api/jobs/active?userId=${userId}`)
    if (!r.ok) throw new Error('Failed to fetch active job')
    return r.json()
  },
  async listJobs(employeeId: string, date?: string): Promise<Job[]> {
    const url = date ? `${BASE}/api/jobs?employeeId=${employeeId}&date=${date}` : `${BASE}/api/jobs?employeeId=${employeeId}`
    const r = await fetch(url)
    if (!r.ok) throw new Error('Failed to fetch jobs')
    return r.json()
  },
  async getJobsReport(startDate: string, endDate: string): Promise<(Job & { employee: Employee | null })[]> {
    const r = await fetch(`${BASE}/api/jobs/report?startDate=${startDate}&endDate=${endDate}`)
    if (!r.ok) throw new Error('Failed to fetch jobs report')
    return r.json()
  },
  async startJob(data: { image: Blob; userId: string; lat: number; lng: number; note: string }): Promise<{ job: Job; checkIn: CheckIn }> {
    const form = new FormData()
    form.append('image',       data.image)
    form.append('userId',      data.userId)
    form.append('lat',         String(data.lat))
    form.append('lng',         String(data.lng))
    form.append('note',        data.note)
    form.append('checkInTime', new Date().toISOString())
    // timeout 90s สำหรับ upload รูป บนเน็ตช้า
    const r = await fetchWithTimeout(`${BASE}/api/jobs/start`, { method: 'POST', body: form }, 90_000)
    if (!r.ok) throw Object.assign(new Error('Failed to start job'), await r.json().catch(() => ({})))
    return r.json()
  },
  async forceEndJob(userId: string, endedAt: string): Promise<void> {
    const r = await fetch(`${BASE}/api/jobs/force-end`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, endedAt }) })
    if (!r.ok) throw Object.assign(new Error('Failed to force-end job'), await r.json().catch(() => ({})))
  },
  async addCheckpoint(jobId: number, data: { image: Blob; userId: string; jobTypeId: number; lat: number; lng: number; note: string }): Promise<CheckIn> {
    const form = new FormData()
    form.append('image',       data.image)
    form.append('userId',      data.userId)
    form.append('jobTypeId',   String(data.jobTypeId))
    form.append('lat',         String(data.lat))
    form.append('lng',         String(data.lng))
    form.append('note',        data.note)
    form.append('checkInTime', new Date().toISOString())
    const r = await fetchWithTimeout(`${BASE}/api/jobs/${jobId}/checkpoint`, { method: 'POST', body: form }, 90_000)
    if (!r.ok) throw new Error('Failed to add checkpoint')
    const res = await r.json()
    return res.checkIn
  },
  async endJob(jobId: number, data: { image: Blob; userId: string; lat: number; lng: number; note: string }): Promise<CheckIn> {
    const form = new FormData()
    form.append('image',       data.image)
    form.append('userId',      data.userId)
    form.append('lat',         String(data.lat))
    form.append('lng',         String(data.lng))
    form.append('note',        data.note)
    form.append('checkInTime', new Date().toISOString())
    const r = await fetchWithTimeout(`${BASE}/api/jobs/${jobId}/end`, { method: 'POST', body: form }, 90_000)
    if (!r.ok) throw new Error('Failed to end job')
    const res = await r.json()
    return res.checkIn
  },
}
