import { useState, useRef, useEffect, useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import imageCompression from 'browser-image-compression'
import liff from '@line/liff'
import { format } from 'date-fns'
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch'
import { Camera, CircleCheckBig, Clock, Plus, ChevronRight, X, TriangleAlert, Settings, RefreshCw, Smartphone } from 'lucide-react'
import { api, type Job, type JobType, type CheckIn } from '../lib/api'

interface Profile { userId: string; displayName: string; pictureUrl: string }

// ─── GPS Helper ────────────────────────────────────────
// ลอง high-accuracy ก่อน ถ้า timeout ให้ fallback เป็น low-accuracy
// ลอง high-accuracy ก่อน ถ้า timeout ให้ fallback เป็น low-accuracy
function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    let isDone = false
    let fallbackTimeout: any = null

    const cleanup = () => {
      if (fallbackTimeout) clearTimeout(fallbackTimeout)
    }

    // ฟังก์ชันย่อยสำหรับดึงตำแหน่ง
    const fetch = (high: boolean, timeout: number) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!isDone) {
            isDone = true
            cleanup()
            resolve(pos)
          }
        },
        (err) => {
          if (isDone) return
          if (high) {
            // ถ้า High Accuracy พลาด/Timeout ให้ลอง Low Accuracy ทันที
            console.warn('GPS High Accuracy failed, falling back to Low Accuracy...')
            fetch(false, 15000)
          } else {
            isDone = true
            cleanup()
            reject(err)
          }
        },
        { 
          enableHighAccuracy: high, 
          timeout: timeout, 
          maximumAge: high ? 0 : 30000 
        }
      )
    }

    // เริ่มต้นที่ High Accuracy 8 วินาที (ถ้าอยู่ในที่เปิดจะไวมาก)
    fetch(true, 8000)

    // ป้องกัน iOS ค้างเงียบ
    fallbackTimeout = setTimeout(() => {
      if (!isDone) {
        isDone = true
        reject(new Error('MANUAL_TIMEOUT'))
      }
    }, 25000)
  })
}

// ─── GPS Error → ข้อความภาษาไทย ──────────────────────
function gpsErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message === 'MANUAL_TIMEOUT') {
    return 'ระบบไม่สามารถดึงตำแหน่ง GPS ได้\nกรุณาไปที่ "การตั้งค่า (Settings)" ของโทรศัพท์ > LINE > ตำแหน่ง (Location) แล้วเลือก "ระหว่างใช้แอป"'
  }
  
  if (err && typeof err === 'object' && 'code' in err) {
    const code = (err as GeolocationPositionError).code
    if (code === 1) return 'ไม่ได้รับสิทธิ์เข้าถึงตำแหน่ง\nกรุณาไปที่ "การตั้งค่า (Settings)" ของโทรศัพท์ > LINE > ตำแหน่ง (Location) แล้วเปิดสิทธิ์'
    if (code === 2) return 'หาสัญญาณ GPS ไม่ได้ กรุณาออกไปพื้นที่โล่งแล้วลองใหม่'
    if (code === 3) return 'GPS หมดเวลา กรุณาเปิดสถานที่บนโทรศัพท์แล้วลองใหม่'
  }
  return 'ไม่สามารถระบุตำแหน่งได้ กรุณาตรวจสอบ GPS'
}

// ─── Retry Fetch สำหรับอินเตอร์เน็ตช้า ─────────────────
async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown
  for (let i = 0; i < maxAttempts; i++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (i < maxAttempts - 1) {
        // รอ 2, 4 วินาที ก่อน retry (exponential backoff)
        await new Promise(r => setTimeout(r, 2000 * (i + 1)))
      }
    }
  }
  throw lastErr
}

function duration(start: string, end?: string | null) {
  const ms = (end ? new Date(end) : new Date()).getTime() - new Date(start).getTime()
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return h > 0 ? `${h}ชม. ${m}น.` : `${m}น.`
}

// ─── Modal ─────────────────────────────────────────────
function Modal({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm px-4 pb-4 animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-5 relative max-h-[90vh] overflow-y-auto">
        {onClose && (
          <button onClick={onClose} className="absolute right-4 top-4 text-gray-400 hover:text-gray-600 bg-white/50 rounded-full p-1 z-10">
            <X className="w-5 h-5" />
          </button>
        )}
        {children}
      </div>
    </div>
  )
}

// ─── Shortcut Guide Modal ──────────────────────────────
function ShortcutGuideModal({ onClose }: { onClose: () => void }) {
  const isInLine = liff.isInClient()
  const isiOS = /iPhone|iPad|iPod/i.test(window.navigator.userAgent)
  
  const handleOpenBrowser = () => {
    liff.openWindow({ url: window.location.href, external: true })
  }

  return (
    <Modal onClose={onClose}>
      <div className="text-center py-2">
        <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-blue-100 shadow-sm">
          <Smartphone className="w-8 h-8 text-blue-600" />
        </div>
        <h3 className="text-lg font-bold text-gray-800 mb-2">ติดตั้งแอปบนหน้าจอหลัก</h3>
        
        {isInLine ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-500 leading-relaxed">
              เพื่อให้ใช้งานได้สะดวกเหมือนแอปทั่วไป <br/>
              กรุณากดปุ่มด้านล่างเพื่อเปิดด้วยเบราว์เซอร์หลัก <br/>
              แล้วทำการติดตั้งลงเครื่องตามคำแนะนำครับ
            </p>
            <button onClick={handleOpenBrowser} className="w-full py-4 bg-line-green text-white font-bold rounded-xl shadow-lg shadow-green-100 active:scale-95 transition-all flex items-center justify-center gap-2">
              🚀 เปิดด้วยเบราว์เซอร์เพื่อติดตั้ง
            </button>
          </div>
        ) : (
          <div className="text-left bg-gray-50 p-4 rounded-xl border border-gray-100">
            <p className="text-sm font-bold text-gray-700 mb-3">ขั้นตอนการติดตั้ง:</p>
            {isiOS ? (
              <ul className="text-sm text-gray-600 space-y-3">
                <li className="flex gap-2">
                  <span className="w-5 h-5 bg-white border rounded flex items-center justify-center text-xs font-bold shrink-0">1</span>
                  <span>กดปุ่ม <span className="font-bold text-blue-600">แชร์ (Share)</span> ที่แถบด้านล่าง</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-5 h-5 bg-white border rounded flex items-center justify-center text-xs font-bold shrink-0">2</span>
                  <span>เลื่อนลงมาแล้วเลือกเมนู <br/><span className="font-bold text-gray-800">"เพิ่มไปยังหน้าจอโฮม"</span></span>
                </li>
              </ul>
            ) : (
              <ul className="text-sm text-gray-600 space-y-3">
                <li className="flex gap-2">
                  <span className="w-5 h-5 bg-white border rounded flex items-center justify-center text-xs font-bold shrink-0">1</span>
                  <span>กดปุ่ม <span className="font-bold text-gray-800">เมนู (3 จุด)</span> ที่มุมขวาบน</span>
                </li>
                <li className="flex gap-2">
                  <span className="w-5 h-5 bg-white border rounded flex items-center justify-center text-xs font-bold shrink-0">2</span>
                  <span>เลือกเมนู <span className="font-bold text-gray-800">"ติดตั้งแอป"</span> หรือ <br/><span className="font-bold text-gray-800">"เพิ่มไปยังหน้าจอหลัก"</span></span>
                </li>
              </ul>
            )}
            <div className="mt-4 pt-3 border-t border-gray-100">
              <p className="text-[10px] text-gray-400 text-center uppercase tracking-wider">Fast & Secure Tracking</p>
            </div>
          </div>
        )}
        
        <button onClick={onClose} className="mt-4 text-sm text-gray-400 font-medium">ไว้ภายหลัง</button>
      </div>
    </Modal>
  )
}

// ─── Status Overlay (แสดงขณะกำลังประมวลผล) ─────────────
function StatusOverlay({ message }: { message: string }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 mx-6 text-center max-w-xs w-full">
        <div className="w-12 h-12 border-4 border-line-green border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-gray-700 font-medium whitespace-pre-line text-sm leading-relaxed">{message}</p>
        <p className="text-gray-400 text-xs mt-2">กรุณาอย่าปิดแอป...</p>
      </div>
    </div>
  )
}

// ─── CheckIn Item ───────────────────────────────────────
function CheckInRow({ ci, onImageClick }: { ci: CheckIn; onImageClick: (url: string) => void }) {
  const isStart = ci.type === 'START'
  const isEnd = ci.type === 'END'
  const typeName = isStart ? 'เริ่มงาน' : isEnd ? 'สิ้นสุดงาน' : ci.jobType?.name ?? 'แวะ'
  const color = isStart ? '#22C55E' : isEnd ? '#EF4444' : ci.jobType?.color ?? '#3B82F6'

  return (
    <div className="flex items-start gap-3 py-2">
      <div className="flex flex-col items-center mt-1">
        <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: color }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-gray-800">{typeName}</p>
        <p className="text-xs text-gray-400">{format(new Date(ci.checkInTime), 'HH:mm น.')}</p>
        {ci.note && <p className="text-sm text-gray-600 mt-1 bg-gray-50 p-2 rounded-lg">{ci.note}</p>}
      </div>
      <button onClick={(e) => { e.stopPropagation(); onImageClick(ci.imageUrl) }} className="flex-shrink-0">
        <img src={ci.imageUrl} className="w-14 h-14 rounded-xl object-cover border border-gray-200" alt="" />
      </button>
    </div>
  )
}

// ─── Cards ─────────────────────────────────────────────
function JobHistoryCard({ job, onImageClick, index }: { job: Job; onImageClick: (url: string) => void; index: number }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="card mb-3 animate-fade-up border border-gray-100 shadow-sm">
      <button className="w-full flex items-center gap-3 text-left p-1" onClick={() => setOpen(o => !o)}>
        <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 font-bold flex items-center justify-center flex-shrink-0">
          #{index}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-gray-800">รอบวิ่งรอบที่ {index}</p>
          <p className="text-xs text-gray-500">
            {format(new Date(job.startedAt), 'HH:mm')}
            {job.endedAt ? ` – ${format(new Date(job.endedAt), 'HH:mm')}` : ''}
            {' · '}{duration(job.startedAt, job.endedAt)}
          </p>
        </div>
        <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded-full">{job.checkIns.length} จุด</span>
        <ChevronRight className={`w-4 h-4 text-gray-300 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <div className="mt-3 space-y-1 border-t border-gray-50 pt-3">
          {job.checkIns.map(ci => <CheckInRow key={ci.id} ci={ci} onImageClick={onImageClick} />)}
        </div>
      )}
    </div>
  )
}

function ActiveJobCard({ job, onImageClick }: { job: Job; onImageClick: (url: string) => void }) {
  return (
    <div className="mx-4 mb-3 rounded-2xl border-2 border-line-green/50 bg-green-50/30 p-4 shadow-sm relative overflow-hidden">
      <div className="absolute top-0 right-0 w-20 h-20 bg-line-green/5 rounded-full -mr-10 -mt-10" />
      <div className="flex items-center gap-2 mb-3">
        <span className="w-3 h-3 rounded-full bg-line-green animate-pulse" />
        <span className="font-bold text-gray-800">รอบวิ่ง (ดำเนินการอยู่)</span>
      </div>
      <p className="text-xs text-gray-500 mb-4 bg-white/80 p-2 rounded-lg inline-block border border-gray-100 shadow-sm">
        <Clock className="inline w-3 h-3 mr-1 text-line-green" />
        เริ่ม {format(new Date(job.startedAt), 'HH:mm น.')} · ผ่านมา {duration(job.startedAt)}
      </p>
      <div className="space-y-1 border-t border-gray-100 pt-3 relative">
        <div className="absolute left-[5px] top-[20px] bottom-4 w-0.5 bg-gray-200 rounded" />
        {job.checkIns.map(ci => <CheckInRow key={ci.id} ci={ci} onImageClick={onImageClick} />)}
      </div>
    </div>
  )
}

// ─── Main StaffApp ─────────────────────────────────────────────
export function StaffApp() {
  const [profile, setProfile]           = useState<Profile | null>(null)
  const [loading, setLoading]           = useState(true)
  const [note, setNote]                 = useState('')
  const [error, setError]               = useState<string | null>(null)
  const [submitting, setSubmitting]     = useState(false)
  const [statusMsg, setStatusMsg]       = useState<string | null>(null)  
  const [retryCount, setRetryCount]     = useState(0)                    
  // เก็บสถานะว่าดึง GPS เสร็จแล้วเตรียมตัวสำหรับ action อะไร
  const [gpsReadyFor, setGpsReadyFor]   = useState<'START' | 'CHECKPOINT' | 'END' | null>(null)
  const [employeeRole, setEmployeeRole]   = useState<'staff' | 'admin'>('staff')

  const [showForceEnd, setShowForceEnd]           = useState(false)
  const [showTaskModal, setShowTaskModal]         = useState(false)
  const [selectedTaskTypeId, setSelectedTaskTypeId] = useState<number | null>(null)
  const [forceEndTime, setForceEndTime]           = useState('')
  const [readyToStartAfterForce, setReadyToStartAfterForce] = useState(false)

  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [showShortcutGuide, setShowShortcutGuide] = useState(false)

  const cachedGpsRef     = useRef<GeolocationPosition | null>(null)
  const pendingActionRef = useRef<typeof gpsReadyFor>(null)
  const fileInputRef     = useRef<HTMLInputElement>(null)
  const queryClient      = useQueryClient()

  useEffect(() => { pendingActionRef.current = gpsReadyFor }, [gpsReadyFor])

  useEffect(() => {
    async function init() {
      try {
        await liff.init({ liffId: import.meta.env.VITE_LIFF_ID })
        if (!liff.isLoggedIn()) { liff.login(); return }
        const p = await liff.getProfile()
        setProfile({ userId: p.userId, displayName: p.displayName, pictureUrl: p.pictureUrl ?? '' })
        const emp = await api.upsertEmployee({ id: p.userId, name: p.displayName, pictureUrl: p.pictureUrl })
        setEmployeeRole(emp.role as 'staff' | 'admin')
      } catch (e) {
        console.warn('LIFF dev fallback:', e)
        const dev = { userId: 'dev-user-001', displayName: 'Dev User', pictureUrl: '' }
        setProfile(dev)
        const emp = await api.upsertEmployee({ id: dev.userId, name: dev.displayName }).catch(() => null)
        if (emp) setEmployeeRole(emp.role as 'staff' | 'admin')
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [])

  const { data: jobTypes = [] } = useQuery<JobType[]>({ queryKey: ['jobTypes'], queryFn: api.listJobTypes })
  const { data: activeJob } = useQuery<Job | null>({
    queryKey: ['activeJob', profile?.userId],
    queryFn: () => api.getActiveJob(profile!.userId),
    enabled: !!profile,
    refetchInterval: 30_000,
  })

  const today = format(new Date(), 'yyyy-MM-dd')
  const { data: todayJobs = [] } = useQuery<Job[]>({
    queryKey: ['jobs', profile?.userId, today],
    queryFn: () => api.listJobs(profile!.userId, today),
    enabled: !!profile,
    refetchInterval: 30_000,
  })
  const completedToday = todayJobs.filter(j => j.status === 'completed')

  // ── FIX (iOS): 2-Step Flow ป้องกัน GPS ค้าง ───────────────
  // ขั้นตอนที่ 1: ดึง GPS จากปุ่มที่ผู้ใช้กดโดยตรง
  const prepareGPS = async (action: 'START' | 'CHECKPOINT' | 'END') => {
    setError(null)
    setStatusMsg('📍 กำลังระบุตำแหน่ง GPS...\n(อาจใช้เวลา 5-15 วินาที)')
    try {
      const pos = await getPosition()
      cachedGpsRef.current = pos
      setStatusMsg(null)
      // แสดงปุ่มถ่ายรูป
      setGpsReadyFor(action)
    } catch (err) {
      setError(gpsErrorMessage(err))
      setStatusMsg(null)
    }
  }

  // ขั้นตอนที่ 2: หลังจากดึง GPS เสร็จแล้ว ผู้ใช้กดปุ่มกล้อง
  const triggerCameraAfterGPS = useCallback(() => {
    if (fileInputRef.current) fileInputRef.current.value = ''
    fileInputRef.current?.click()
  }, [])

  const handleStartCheckpoint = () => {
    setError(null)
    setShowTaskModal(true)
  }

  // ── ขั้นตอนที่ 3: จัดการรูปที่ถ่ายมาแล้ว Upload ───────────────
  const handleFileSelected = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const action = pendingActionRef.current

    if (!file || !action || !profile) return
    if (!activeJob && action !== 'START') return

    if (fileInputRef.current) fileInputRef.current.value = ''

    setSubmitting(true)
    setError(null)

    try {
      const pos = cachedGpsRef.current
      if (!pos) throw new Error('GPS Data lost, please try again.')

      setStatusMsg('🗜️ กำลังบีบอัดรูปภาพ...')
      let compressed: Blob = file
      try {
        compressed = await imageCompression(file, {
          maxSizeMB: 0.3,         
          maxWidthOrHeight: 900,  
          useWebWorker: false,    
          initialQuality: 0.80,  
          exifOrientation: -1,    
        })
      } catch (compErr) {
        console.warn('Image compression failed, using original:', compErr)
        compressed = file
      }

      const base = {
        image: compressed,
        userId: profile.userId,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        note,
      }

      setStatusMsg('☁️ กำลังอัพโหลดข้อมูล...\n(อาจใช้เวลาหากเน็ตช้า)')
      setRetryCount(0)

      await withRetry(async () => {
        if (action === 'START') {
          await api.startJob(base)
        } else if (action === 'CHECKPOINT') {
          await api.addCheckpoint(activeJob!.id, { ...base, jobTypeId: selectedTaskTypeId! })
          setShowTaskModal(false)
          setSelectedTaskTypeId(null)
        } else if (action === 'END') {
          await api.endJob(activeJob!.id, base)
        }
      }, 3)

      setNote('')
      setStatusMsg(null)
      setGpsReadyFor(null) // ซ่อน Modal
      setReadyToStartAfterForce(false)
      cachedGpsRef.current = null
      queryClient.invalidateQueries({ queryKey: ['activeJob'] })
      queryClient.invalidateQueries({ queryKey: ['jobs'] })

    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่'
      setError(msg)
      setStatusMsg(null)
      setGpsReadyFor(null)
    } finally {
      setSubmitting(false)
    }
  }, [profile, activeJob, note, selectedTaskTypeId, queryClient])

  const handleStartNewTrip = () => {
    setError(null)
    if (activeJob) {
      const now = new Date()
      now.setSeconds(0, 0)
      setForceEndTime(now.toISOString().slice(0, 16))
      setShowForceEnd(true)
    } else {
      prepareGPS('START')
    }
  }

  const handleForceEndConfirm = async () => {
    if (!profile || !forceEndTime) return
    setSubmitting(true)
    try {
      await api.forceEndJob(profile.userId, new Date(forceEndTime).toISOString())
      queryClient.invalidateQueries({ queryKey: ['activeJob'] })
      queryClient.invalidateQueries({ queryKey: ['jobs'] })
      setShowForceEnd(false)
      setForceEndTime('')
      setReadyToStartAfterForce(true)
    } catch (err: unknown) {
      const e = err as Record<string, string>
      setError(e.error === 'END_TIME_IN_FUTURE' ? 'เวลาผิดพลาด: ห้ามใส่เวลาในอนาคต' : 'ระบบขัดข้อง กรุณาลองใหม่')
    } finally {
      setSubmitting(false)
    }
  }

  const nowStr = new Date().toISOString().slice(0, 16)

  if (loading) return (
    <div className="h-screen flex flex-col items-center justify-center bg-gray-50 gap-3">
      <div className="w-10 h-10 border-4 border-line-green border-t-transparent rounded-full animate-spin" />
      <p className="text-gray-500 text-sm">กำลังโหลด...</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-gray-50 pb-12 w-full max-w-md mx-auto shadow-sm">
      {/* ── Modal ให้เรียกกล้องหลังจาก GPS พร้อมแล้ว ── */}
      {gpsReadyFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
          <div className="bg-white w-full max-w-sm rounded-2xl p-6 text-center shadow-2xl animate-in zoom-in duration-200">
            <div className="w-16 h-16 bg-line-green/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Camera className="w-8 h-8 text-line-green" />
            </div>
            <h3 className="text-lg font-bold text-gray-800 mb-2">GPS พร้อมใช้งานแล้ว</h3>
            <p className="text-gray-500 text-sm mb-6">กรุณากดปุ่มด้านล่างเพื่อถ่ายภาพประกอบการเช็คอิน</p>
            <button
              onClick={triggerCameraAfterGPS}
              className="w-full py-3 bg-line-green text-white font-bold rounded-xl active:scale-95 transition-transform"
            >
              📸 เปิดอุปกรณ์ถ่ายภาพ
            </button>
            <button
              onClick={() => { setGpsReadyFor(null); cachedGpsRef.current = null; }}
              className="w-full mt-3 py-2 text-gray-500 font-medium active:bg-gray-100 rounded-xl"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      )}

      {statusMsg && <StatusOverlay message={statusMsg} />}

      <header className="bg-white border-b px-4 py-3 sticky top-0 z-10">
        <div className="flex items-center gap-3">
          {profile?.pictureUrl
            ? <img src={profile.pictureUrl} className="w-10 h-10 rounded-full" alt="" />
            : <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center">{profile?.displayName[0]}</div>
          }
          <div className="flex-1">
            <p className="font-bold">{profile?.displayName}</p>
            <p className="text-xs text-gray-500">{format(new Date(), 'dd/MM/yyyy')} • {employeeRole === 'admin' ? 'Admin' : 'Staff'}</p>
          </div>
          {/* Smart Shortcut Button: Changes behavior based on LINE vs Browser */}
          <button onClick={() => setShowShortcutGuide(true)} className="p-2 text-line-green hover:text-green-700 transition-colors bg-green-50 hover:bg-green-100 rounded-full flex gap-1 items-center" title="สร้างชอร์ตคัตหน้าจอ">
            <Smartphone className="w-4 h-4" />
            <span className="text-xs font-bold hidden sm:inline">สร้างหน้าจอโฮม</span>
          </button>
          {employeeRole === 'admin' && (
            <a href="/admin" className="p-2 text-gray-400 hover:text-gray-800 transition-colors bg-gray-50 hover:bg-gray-100 rounded-full">
              <Settings className="w-5 h-5" />
            </a>
          )}
        </div>
      </header>

      {error && (
        <div className="mx-4 mt-4 bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-sm whitespace-pre-line">
          <p className="font-semibold mb-1">⚠️ เกิดข้อผิดพลาด</p>
          <p>{error}</p>
          {retryCount > 0 && <p className="text-xs text-red-500 mt-1">ลองซ้ำ {retryCount} ครั้งแล้ว</p>}
        </div>
      )}

      {/* Note Input */}
      <div className="p-4">
        <input type="text" value={note} onChange={e => setNote(e.target.value)}
          placeholder="บันทึกย่อ (หมายเหตุ)..."
          className="w-full px-4 py-3 border rounded-xl" />
      </div>

      {/* Action Buttons */}
      <div className="px-4 pb-4 space-y-3">
        {/* FIX (iOS): หลังปิดรอบเก่า แสดงปุ่มพิเศษให้ผู้ใช้กดเองโดยตรง */}
        {readyToStartAfterForce ? (
          <button
            onClick={() => {
              setReadyToStartAfterForce(false)
              prepareGPS('START')   // safe: ถูกเรียกจาก onClick โดยตรง เริ่ม 2-Step Flow
            }}
            className="w-full bg-green-500 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 animate-pulse"
          >
            <Camera className="w-5 h-5" />
            กดที่นี่เพื่อถ่ายภาพเริ่มรอบใหม่
          </button>
        ) : activeJob ? (
          <>
            <button disabled={submitting} onClick={handleStartCheckpoint} className="w-full bg-blue-600 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2">
              <Camera className="w-5 h-5"/> {submitting && pendingActionRef.current === 'CHECKPOINT' ? 'กำลังบันทึก...' : 'แวะสถานที่ / ทำงาน'}
            </button>
            <button disabled={submitting} onClick={() => prepareGPS('END')} className="w-full border-2 border-red-500 text-red-500 font-bold py-3 rounded-xl flex items-center justify-center gap-2">
              <CircleCheckBig className="w-5 h-5"/> {submitting && pendingActionRef.current === 'END' ? 'กำลังสิ้นสุด...' : 'สิ้นสุดรอบวิ่ง (กลับถึงออฟฟิศ)'}
            </button>
          </>
        ) : (
          <button disabled={submitting} onClick={handleStartNewTrip} className="w-full bg-green-500 text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2">
            <Plus className="w-5 h-5"/> {submitting ? 'กำลังเริ่ม...' : 'ออกจากออฟฟิศ เริ่มรอบใหม่'}
          </button>
        )}
      </div>

      {activeJob && <ActiveJobCard job={activeJob} onImageClick={setPreviewImage} />}

      <div className="p-4">
        <h2 className="text-sm font-bold text-gray-500 mb-2">ประวัติของวันนี้</h2>
        {completedToday.map((j, i) => <JobHistoryCard key={j.id} index={i+1} job={j} onImageClick={setPreviewImage} />)}
        {completedToday.length === 0 && <p className="text-sm text-gray-400">ยังไม่มีประวัติ</p>}
      </div>

      {/*
        FIX (iOS): เปลี่ยนจาก className="hidden" (display:none) เป็น style inline
        iOS Safari บางเวอร์ชันบล็อก .click() บน element ที่ display:none
        วิธีที่ถูกต้องคือซ่อนด้วย opacity:0 + position:absolute + ขนาด 0x0
      */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        style={{
          position: 'fixed',
          top: '-100px',
          left: '-100px',
          width: '1px',
          height: '1px',
          opacity: 0,
          zIndex: -1,
        }}
      />

      {/* Task Modal for Checkpoint */}
      {showTaskModal && (
        <Modal onClose={() => setShowTaskModal(false)}>
          <h3 className="font-bold text-lg mb-3">คุณแวะจุดนี้เพื่อทำอะไร?</h3>
          <div className="flex flex-wrap gap-2 mb-4">
            {jobTypes.map(jt => (
              <button key={jt.id} onClick={() => setSelectedTaskTypeId(jt.id)}
                className={`px-3 py-2 border rounded-lg ${selectedTaskTypeId === jt.id ? 'text-white' : 'bg-gray-50 text-gray-700'}`}
                style={selectedTaskTypeId === jt.id ? { background: jt.color, borderColor: jt.color } : {}}>
                {jt.name}
              </button>
            ))}
          </div>
          {/* 2-Step Flow สำหรับจุดแวะ: กดปุ่มเพื่อเตรียม GPS แล้วปิด Modal จากนั้น Camera Modal จะเด้งขึ้นมาแทน */}
          <button disabled={!selectedTaskTypeId || submitting} onClick={() => { setShowTaskModal(false); prepareGPS('CHECKPOINT'); }}
            className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl disabled:opacity-50">
            {submitting ? 'กำลังรอภาพ...' : 'เตรียมถ่ายภาพเช็คอิน'}
          </button>
        </Modal>
      )}

      {/* Force End Modal */}
      {showForceEnd && activeJob && (
        <Modal onClose={() => setShowForceEnd(false)}>
          <div className="flex items-center gap-2 mb-3 text-amber-600"><TriangleAlert className="w-5 h-5"/> <h3 className="font-bold">มีรอบเก่าค้างอยู่</h3></div>
          <p className="text-sm text-gray-600 mb-1">รอบเก่าเริ่มเมื่อ: {format(new Date(activeJob.startedAt), 'HH:mm น.')}</p>
          <p className="text-xs text-gray-400 mb-3">กรุณาระบุเวลาสิ้นสุดรอบเก่าก่อน แล้วระบบจะให้ถ่ายภาพเริ่มรอบใหม่</p>
          <input type="datetime-local" value={forceEndTime} max={nowStr} onChange={e => setForceEndTime(e.target.value)}
            className="w-full p-3 border rounded-xl mb-4" />
          <button disabled={submitting} onClick={handleForceEndConfirm} className="w-full py-3 bg-red-500 text-white font-bold rounded-xl flex items-center justify-center gap-2">
            {submitting ? <><RefreshCw className="w-4 h-4 animate-spin"/> กำลังบันทึก...</> : 'ปิดรอบเก่า และเตรียมเริ่มรอบใหม่'}
          </button>
        </Modal>
      )}

      {/* Image Preview Modal */}
      {previewImage && (
        <Modal onClose={() => setPreviewImage(null)}>
          <div className="w-full h-full flex items-center justify-center p-2" onClick={e => e.stopPropagation()}>
            <TransformWrapper initialScale={1} minScale={0.5} maxScale={4} centerOnInit>
              <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }}>
                <img src={previewImage} className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg shadow-2xl" alt="Preview" />
              </TransformComponent>
            </TransformWrapper>
          </div>
        </Modal>
      )}
      {/* Shortcut Guide Modal */}
      {showShortcutGuide && (
        <ShortcutGuideModal onClose={() => setShowShortcutGuide(false)} />
      )}
    </div>
  )
}
