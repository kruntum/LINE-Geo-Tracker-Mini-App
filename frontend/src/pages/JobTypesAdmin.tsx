import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Plus, Pencil, Trash2, X, Check } from 'lucide-react'
import { api, type JobType } from '../lib/api'

const PRESET_COLORS = [
  '#6366F1','#8B5CF6','#EC4899','#EF4444',
  '#F59E0B','#10B981','#3B82F6','#14B8A6',
  '#F97316','#06C755','#64748B','#1E293B',
]

interface FormState { name: string; color: string }

function JobTypeForm({ init, onSave, onCancel, loading }: {
  init: FormState
  onSave: (v: FormState) => void
  onCancel: () => void
  loading: boolean
}) {
  const [name,  setName]  = useState(init.name)
  const [color, setColor] = useState(init.color)
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-xl p-4 space-y-3">
      <input
        type="text" placeholder="ชื่อประเภทงาน…" value={name}
        onChange={e => setName(e.target.value)}
        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-line-green/40" />
      <div>
        <p className="text-xs text-gray-500 mb-2">เลือกสี</p>
        <div className="flex flex-wrap gap-2 mb-2">
          {PRESET_COLORS.map(c => (
            <button key={c} onClick={() => setColor(c)}
              className="w-7 h-7 rounded-full border-2 transition-transform hover:scale-110"
              style={{ background: c, borderColor: color === c ? '#1f2937' : 'transparent' }} />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={e => setColor(e.target.value)}
            className="w-8 h-8 rounded cursor-pointer border border-gray-200" />
          <span className="text-xs text-gray-500">หรือเลือกสีเอง: <code className="font-mono">{color}</code></span>
        </div>
      </div>
      <div className="flex gap-2 pt-1">
        <button onClick={() => onSave({ name, color })} disabled={!name || loading}
          className="flex items-center gap-1.5 px-4 py-2 bg-line-green text-white text-sm font-medium rounded-lg disabled:opacity-50 hover:bg-line-dark transition-colors">
          <Check className="w-4 h-4" /> {loading ? 'กำลังบันทึก…' : 'บันทึก'}
        </button>
        <button onClick={onCancel}
          className="flex items-center gap-1.5 px-4 py-2 bg-white border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50 transition-colors">
          <X className="w-4 h-4" /> ยกเลิก
        </button>
      </div>
    </div>
  )
}

export function JobTypesAdmin() {
  const [adding,   setAdding]   = useState(false)
  const [editId,   setEditId]   = useState<number | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const queryClient = useQueryClient()

  const { data: jobTypes = [], isLoading } = useQuery<JobType[]>({
    queryKey: ['jobTypes'],
    queryFn: api.listJobTypes,
  })

  const createMutation = useMutation({
    mutationFn: ({ name, color }: FormState) => api.createJobType(name, color),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['jobTypes'] }); setAdding(false) },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: FormState }) => api.updateJobType(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['jobTypes'] }); setEditId(null) },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteJobType(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['jobTypes'] }); setDeleteId(null) },
  })

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center gap-4 shadow-sm sticky top-0 z-10">
        <a href="/admin" className="flex items-center gap-1 text-gray-400 hover:text-line-green text-sm transition-colors">
          <ChevronLeft className="w-4 h-4" /> Admin
        </a>
        <h1 className="font-bold text-gray-900">จัดการประเภทงาน</h1>
        <button
          onClick={() => { setAdding(true); setEditId(null) }}
          className="ml-auto flex items-center gap-1.5 px-4 py-2 bg-line-green text-white text-sm font-medium rounded-xl hover:bg-line-dark transition-colors">
          <Plus className="w-4 h-4" /> เพิ่มประเภทงาน
        </button>
      </header>

      <main className="max-w-xl mx-auto p-6 space-y-4">
        {/* Add form */}
        {adding && (
          <JobTypeForm
            init={{ name: '', color: '#3B82F6' }}
            onSave={v => createMutation.mutate(v)}
            onCancel={() => setAdding(false)}
            loading={createMutation.isPending} />
        )}

        {/* List */}
        {isLoading ? (
          <div className="text-center py-12 text-gray-400">กำลังโหลด…</div>
        ) : jobTypes.length === 0 && !adding ? (
          <div className="text-center py-12 text-gray-400">
            <p className="mb-2">ยังไม่มีประเภทงาน</p>
            <button onClick={() => setAdding(true)} className="text-line-green hover:underline text-sm">+ เพิ่มเลย</button>
          </div>
        ) : (
          <ul className="space-y-2">
            {jobTypes.map(jt => (
              <li key={jt.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                {editId === jt.id ? (
                  <div className="p-4">
                    <JobTypeForm
                      init={{ name: jt.name, color: jt.color }}
                      onSave={v => updateMutation.mutate({ id: jt.id, data: v })}
                      onCancel={() => setEditId(null)}
                      loading={updateMutation.isPending} />
                  </div>
                ) : deleteId === jt.id ? (
                  <div className="p-4 bg-red-50 flex items-center gap-3">
                    <span className="text-sm text-red-700 flex-1">ลบ "<strong>{jt.name}</strong>" ใช่ไหม?</span>
                    <button onClick={() => deleteMutation.mutate(jt.id)}
                      className="px-3 py-1.5 bg-red-500 text-white text-xs rounded-lg hover:bg-red-600">
                      {deleteMutation.isPending ? 'กำลังลบ…' : 'ยืนยันลบ'}
                    </button>
                    <button onClick={() => setDeleteId(null)} className="px-3 py-1.5 bg-white border text-xs rounded-lg">ยกเลิก</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3">
                    <span className="w-5 h-5 rounded-full flex-shrink-0 border border-white shadow-sm" style={{ background: jt.color }} />
                    <span className="flex-1 font-medium text-gray-800">{jt.name}</span>
                    <code className="text-xs text-gray-400 font-mono mr-2">{jt.color}</code>
                    <button onClick={() => { setEditId(jt.id); setAdding(false) }}
                      className="p-1.5 text-gray-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition-colors">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => setDeleteId(jt.id)}
                      className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
