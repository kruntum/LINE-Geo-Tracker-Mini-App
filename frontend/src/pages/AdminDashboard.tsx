import { useState, useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin, ChevronLeft, Download, Route, Navigation } from 'lucide-react'
import { api, type Job, type Employee } from '../lib/api'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const TYPE_LABEL: Record<string, string> = { START: 'เริ่มงาน (ออกจากออฟฟิศ)', END: 'สิ้นสุดงาน (กลับออฟฟิศ)' }

function formatDuration(ms: number) {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (h === 0 && m === 0) return '0 นาที'
  return h > 0 ? `${h}ชม. ${m}นาที` : `${m}นาที`
}

// ─── Modal ─────────────────────────────────────────────
function Modal({ children, onClose }: { children: React.ReactNode; onClose?: () => void }) {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div className="relative max-w-4xl max-h-screen" onClick={e => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

interface RouteMapProps {
  jobsToShow: Job[]
  onImageClick: (url: string) => void
  preference: 'fastest' | 'shortest'
}

function RouteMap({ jobsToShow, onImageClick, preference }: RouteMapProps) {
  const mapRef  = useRef<HTMLDivElement>(null)
  const leafRef = useRef<L.Map | null>(null)
  const apiKey = import.meta.env.VITE_ORS_API_KEY 

  useEffect(() => {
    if (!mapRef.current) return
    if (!leafRef.current) {
      leafRef.current = L.map(mapRef.current).setView([13.756, 100.502], 12)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { 
        attribution: '© OpenStreetMap | Routing by <a href="https://openrouteservice.org" target="_blank">OpenRouteService</a>', 
        maxZoom: 19 
      }).addTo(leafRef.current)
    }
    const map = leafRef.current
    map.eachLayer(l => { if (!(l instanceof L.TileLayer)) map.removeLayer(l) })
    if (!jobsToShow || jobsToShow.length === 0) return

    const allLatLngs: L.LatLngTuple[] = []
    const colors = ['#3B82F6', '#EF4444', '#F59E0B', '#10B981', '#8B5CF6', '#EC4899', '#06B6D4']

    jobsToShow.forEach((job, jobIndex) => {
      if (!job.checkIns || job.checkIns.length === 0) return
      
      const latlngs = job.checkIns.map(c => [c.lat, c.lng] as L.LatLngTuple)
      allLatLngs.push(...latlngs)
      const routeColor = colors[jobIndex % colors.length]

      // ดึงเส้นทางตามถนนกูเกิลจาก OpenRouteService (ORS)
      if (latlngs.length >= 2) {
        // ORS ใช้ [lng, lat]
        const coordinates = job.checkIns.map(c => [c.lng, c.lat])
        
        if (apiKey) {
          fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Accept': 'application/json, application/geo+json, application/gpx+xml, img/png; charset=utf-8',
              'Authorization': apiKey
            },
            body: JSON.stringify({
              coordinates,
              preference: preference, // 'fastest' หรือ 'shortest'
            })
          })
            .then(r => {
              if (!r.ok) {
                return r.json().then(err => {
                  console.error('ORS API Error:', err)
                  throw new Error(err.error?.message || 'ORS API Failed')
                })
              }
              return r.json()
            })
            .then(data => {
              if (data.features && data.features[0]) {
                const routeLatLngs = data.features[0].geometry.coordinates.map((c: number[]) => [c[1], c[0]] as L.LatLngTuple)
                L.polyline(routeLatLngs, { color: routeColor, weight: 5, opacity: 0.8 }).addTo(map)
              } else {
                console.warn('ORS returned no features:', data)
                L.polyline(latlngs, { color: routeColor, weight: 4, opacity: 0.7, dashArray: '8, 8' }).addTo(map)
              }
            })
            .catch((err) => {
              console.error('ORS Fetch Error:', err)
              L.polyline(latlngs, { color: routeColor, weight: 4, opacity: 0.7, dashArray: '8, 8' }).addTo(map)
            })
        } else {
          // Fallback ถ้าไม่มี API Key หรือ API Error
          console.warn('VITE_ORS_API_KEY is missing')
          L.polyline(latlngs, { color: routeColor, weight: 4, opacity: 0.7, dashArray: '8, 8' }).addTo(map)
        }
      }

      job.checkIns.forEach((c, i) => {
        const isStart = c.type === 'START'
        const isEnd = c.type === 'END'
        const color = isStart ? '#22C55E' : isEnd ? '#EF4444' : c.jobType?.color ?? '#3B82F6'
        const title = isStart || isEnd ? TYPE_LABEL[c.type] : c.jobType?.name ?? 'จุดแวะ'

        const icon = L.divIcon({
          className: '',
          html: `<div style="width:28px;height:28px;background:${color};border:3px solid ${routeColor};border-radius:50%;box-shadow:0 2px 8px rgba(0,0,0,0.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:bold;font-size:11px;">${i + 1}</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        })
        
        const popupName = job.employee?.name ? `<div style="font-size:11px;color:#111827;font-weight:700;margin-bottom:2px">👤 ${job.employee.name}</div>` : ''
        const marker = L.marker([c.lat, c.lng], { icon }).addTo(map)
        
        const popupContent = document.createElement('div')
        popupContent.innerHTML = `
          <div style="font-family:Inter,sans-serif;min-width:180px">
            ${popupName}
            <div style="font-weight:600;color:${color};margin-bottom:4px">${title}</div>
            <div style="font-size:12px;color:#6B7280;margin-bottom:6px">${format(new Date(c.checkInTime), 'HH:mm น.')}</div>
            ${c.note ? `<div style="font-size:12px;margin-bottom:8px;padding:4px;background:#f3f4f6;border-radius:4px;">${c.note}</div>` : ''}
            <img src="${c.imageUrl}" style="width:100%;border-radius:8px;max-height:120px;object-fit:cover;cursor:pointer;" class="leaflet-popup-img"/>
          </div>`
        
        marker.bindPopup(popupContent)
        marker.on('popupopen', () => {
          const img = popupContent.querySelector('.leaflet-popup-img')
          if (img) img.addEventListener('click', () => onImageClick(c.imageUrl))
        })
      })
    })

    if (allLatLngs.length > 0) {
      map.fitBounds(allLatLngs, { padding: [40, 40] })
    }
  }, [jobsToShow, onImageClick, preference, apiKey])

  return <div ref={mapRef} className="map-container" />
}

export function AdminDashboard() {
  const [selectedUserId, setSelectedUserId] = useState('ALL')
  const [selectedDate,   setSelectedDate]   = useState(format(new Date(), 'yyyy-MM-dd'))
  const [selectedJob,    setSelectedJob]    = useState<Job | null>(null)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [routingPref, setRoutingPref] = useState<'fastest' | 'shortest'>('fastest')

  const { data: employees = [] } = useQuery<Employee[]>({ queryKey: ['employees'], queryFn: api.listEmployees })
  const { data: jobs = [] } = useQuery<Job[]>({
    queryKey: ['jobs', selectedUserId, selectedDate],
    queryFn: () => api.listJobs(selectedUserId, selectedDate),
    enabled: !!selectedUserId,
  })

  // แสดงผลแผนที่: ถ้าไม่ได้เจาะจงคลิกรอบไหนเลย ให้โชว์รอบทั้งหมด!
  const jobsToShow = selectedJob ? [selectedJob] : jobs

  useEffect(() => { 
    if (jobs.length > 0) {
      if (selectedUserId !== 'ALL') setSelectedJob(jobs[0])
      else setSelectedJob(null) 
    } else {
      setSelectedJob(null)
    }
  }, [jobs, selectedUserId])

  const [showReportModal, setShowReportModal] = useState(false)
  const [reportStart, setReportStart] = useState(selectedDate)
  const [reportEnd, setReportEnd] = useState(selectedDate)

  const selectedEmployee = employees.find(e => e.id === selectedUserId)

  const executeDownloadReport = async () => {
    try {
      const data = await api.getJobsReport(reportStart, reportEnd)
      let csv = '\uFEFFวันที่,ชื่อพนักงาน,เวลาออกออฟฟิศ,เวลากลับออฟฟิศ,รวมเวลา(รอบวิ่ง),จำนวนจุดแวะพัก,รายละเอียดการแวะ\n'
      
      data.forEach(job => {
        const dateStr = format(new Date(job.startedAt), 'dd/MM/yyyy')
        const empName = job.employee?.name ?? 'ไม่ระบุ'
        const startTimeStr = format(new Date(job.startedAt), 'HH:mm น.')
        const endTimeStr = job.endedAt ? format(new Date(job.endedAt), 'HH:mm น.') : 'ยังไม่จบงาน'
        const totalDuration = job.endedAt ? formatDuration(new Date(job.endedAt).getTime() - new Date(job.startedAt).getTime()) : '-'
        const checkPointsCount = job.checkIns.length
        
        let details = ''
        let prevTime = new Date(job.startedAt).getTime()
        job.checkIns.forEach((ci, idx) => {
          const time = new Date(ci.checkInTime).getTime()
          const diff = formatDuration(time - prevTime)
          prevTime = time
          
          const isStart = ci.type === 'START'
          const isEnd = ci.type === 'END'
          const title = isStart || isEnd ? TYPE_LABEL[ci.type] : ci.jobType?.name ?? 'ไม่ระบุ'
          
          details += `${idx+1}. ${title} (${format(time, 'HH:mm')}, ${diff}) | `
        })
        details = details.replace(/ \| $/, '')
        const safeDetails = `"${details.replace(/"/g, '""')}"`
        
        csv += `${dateStr},${empName},${startTimeStr},${endTimeStr},${totalDuration},${checkPointsCount},${safeDetails}\n`
      })
      
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Report_${reportStart}_to_${reportEnd}.csv`
      a.click()
      URL.revokeObjectURL(url)
      setShowReportModal(false)
    } catch (err) {
      console.error(err)
      alert('เกิดข้อผิดพลาดในการโหลด Report (โปรดตรวจสอบการเชื่อมต่อ)')
    }
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-gray-50 overflow-hidden">
      <header className="bg-white border-b border-gray-200 px-4 md:px-6 py-3 flex flex-col md:flex-row md:items-center gap-4 shadow-sm flex-shrink-0 z-20">
        <div className="flex items-center justify-between w-full md:w-auto">
          <a href="/" className="flex items-center gap-1 text-gray-400 hover:text-line-green text-sm transition-colors">
            <ChevronLeft className="w-4 h-4" /> Staff
          </a>
          <div className="flex items-center gap-2 md:hidden">
            <MapPin className="w-5 h-5 text-line-green" />
            <span className="font-bold text-gray-900">Admin</span>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-2">
          <MapPin className="w-5 h-5 text-line-green" />
          <span className="font-bold text-gray-900">Admin Dashboard</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:gap-3 md:ml-auto w-full md:w-auto">
          <select className="border px-3 py-2 rounded-lg text-sm flex-1 md:flex-none" value={selectedUserId} onChange={e => setSelectedUserId(e.target.value)}>
            <option value="ALL">ดูทุกคน (All Employees)</option>
            {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} className="border px-3 py-2 rounded-lg text-sm flex-1 md:flex-none" />
          <button onClick={() => setShowReportModal(true)} className="text-sm bg-green-50 text-line-green border-green-200 border px-3 py-2 rounded-lg font-bold flex items-center justify-center gap-1 hover:bg-green-100 w-full md:w-auto">
            <Download className="w-4 h-4"/> โหลด Report
          </button>
          <a href="/admin/job-types" className="text-sm bg-gray-100 border px-3 py-2 rounded-lg text-gray-600 hover:text-line-green w-full md:w-auto text-center mt-2 md:mt-0">จัดการประเภทจุดแวะ</a>
          <a href="/admin/employees" className="text-sm bg-blue-50 border border-blue-200 px-3 py-2 rounded-lg text-blue-600 hover:text-blue-800 font-bold w-full md:w-auto text-center mt-2 md:mt-0">จัดการพนักงาน</a>
        </div>
      </header>

      <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
        <aside className="w-full md:w-80 bg-white border-b md:border-b-0 md:border-r border-gray-200 flex flex-col overflow-hidden flex-shrink-0 md:h-full h-[40vh]">
          <div className="p-4 border-b flex-shrink-0">
            <h2 className="font-bold text-gray-800 tracking-wide text-sm">{selectedUserId === 'ALL' ? 'แผนที่รวมพนักงานทุกคน' : selectedEmployee?.name || 'ไม่ได้เลือกพนักงาน'}</h2>
            <p className="text-xs text-gray-500 mt-1">วันนี้มีวิ่งทั้งหมด {jobs.length} กะงาน</p>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {jobs.map((j, i) => (
              <div key={j.id} className={`border rounded-xl cursor-pointer transition-colors ${selectedJob?.id === j.id ? 'border-line-green bg-green-50 shadow-sm' : 'border-gray-200 hover:bg-gray-50'}`} 
                   onClick={() => setSelectedJob(selectedJob?.id === j.id ? null : j)}>
                <div className="p-3 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    {selectedUserId === 'ALL' && <div className="text-[11px] font-bold text-line-green mb-0.5">👤 {j.employee?.name}</div>}
                    <p className="font-bold text-gray-800 text-sm">กะงานที่ {i+1}</p>
                    <p className="text-xs text-gray-500">{format(new Date(j.startedAt), 'HH:mm')} - {j.endedAt ? format(new Date(j.endedAt), 'HH:mm') : 'กำลังดำเนินการ'}</p>
                  </div>
                  <span className="text-xs bg-white border px-2 py-1 rounded-lg">{j.checkIns.length} จุดแวะ</span>
                </div>
                {selectedJob?.id === j.id && (
                  <div className="p-3 space-y-3 bg-white/50 rounded-b-xl">
                    {j.checkIns.map(ci => {
                      const isStart = ci.type === 'START'
                      const isEnd = ci.type === 'END'
                      const title = isStart || isEnd ? TYPE_LABEL[ci.type] : ci.jobType?.name ?? 'ไม่ระบุ'
                      const color = isStart ? '#22C55E' : isEnd ? '#EF4444' : ci.jobType?.color ?? '#3B82F6'

                      return (
                        <div key={ci.id} className="flex gap-2">
                          <span className="w-2 h-2 rounded-full mt-1.5 flex-shrink-0" style={{ background: color }} />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-800 truncate" style={{ color: color === '#22C55E' || color === '#EF4444' ? color : undefined }}>{title}</p>
                            <p className="text-xs text-gray-400">{format(new Date(ci.checkInTime), 'HH:mm น.')} {ci.note ? `— ${ci.note}` : ''}</p>
                          </div>
                          <img src={ci.imageUrl} className="w-10 h-10 object-cover rounded shadow-sm hover:scale-105 transition-transform flex-shrink-0" onClick={(e) => { e.stopPropagation(); setPreviewImage(ci.imageUrl) }} alt=""/>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </aside>

        <main className="flex-1 relative min-h-[40vh] md:min-h-0 bg-gray-100">
          {/* Routing Preference Toggle */}
          <div className="absolute top-4 right-4 z-[1000] bg-white rounded-xl shadow-lg border border-gray-200 p-1 flex">
            <button 
              onClick={() => setRoutingPref('fastest')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${routingPref === 'fastest' ? 'bg-line-green text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              <Navigation className="w-3.5 h-3.5" /> เร็วที่สุด
            </button>
            <button 
              onClick={() => setRoutingPref('shortest')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${routingPref === 'shortest' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              <Route className="w-3.5 h-3.5" /> สั้นที่สุด
            </button>
          </div>

          <RouteMap jobsToShow={jobsToShow} onImageClick={setPreviewImage} preference={routingPref} />
        </main>
      </div>

      {previewImage && (
        <Modal onClose={() => setPreviewImage(null)}>
          <div className="w-full h-full flex items-center justify-center p-2" onClick={e => e.stopPropagation()}>
            <TransformWrapper initialScale={1} minScale={0.5} maxScale={4} centerOnInit>
              <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }}>
                <img src={previewImage} className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg shadow-2xl" alt="Preview Full" />
              </TransformComponent>
            </TransformWrapper>
          </div>
        </Modal>
      )}

      {showReportModal && (
        <Modal onClose={() => setShowReportModal(false)}>
          <div className="bg-white rounded-2xl overflow-hidden w-[90vw] max-w-sm mx-auto shadow-2xl">
            <h2 className="text-xl font-bold bg-[#00B900] text-white p-4">โหลดรายงานสรุป (Excel/CSV)</h2>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-1 text-gray-700">ตั้งแต่วันที่</label>
                <input type="date" className="border w-full p-2 rounded outline-none flex-1 font-mono text-sm" value={reportStart} onChange={e => setReportStart(e.target.value)} />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1 text-gray-700">ถึงวันที่</label>
                <input type="date" className="border w-full p-2 rounded outline-none flex-1 font-mono text-sm" value={reportEnd} onChange={e => setReportEnd(e.target.value)} />
              </div>
            </div>
            <div className="p-4 border-t flex flex-wrap gap-2 bg-gray-50">
              <button onClick={executeDownloadReport} className="flex-1 bg-green-500 hover:bg-green-600 text-white py-2.5 rounded-lg font-bold flex items-center justify-center gap-2 shadow-sm transition-colors">
                <Download className="w-4 h-4"/> โหลดไฟล์
              </button>
              <button onClick={() => setShowReportModal(false)} className="flex-1 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 py-2.5 rounded-lg font-bold transition-colors">ยกเลิก</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
