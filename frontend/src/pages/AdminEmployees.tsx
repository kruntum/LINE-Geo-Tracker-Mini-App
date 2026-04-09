import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Loader2 } from 'lucide-react'
import { api, type Employee } from '../lib/api'

export function AdminEmployees() {
  const queryClient = useQueryClient()
  const { data: employees = [], isLoading } = useQuery<Employee[]>({
    queryKey: ['employees'],
    queryFn: api.listEmployees,
  })

  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const handleRoleChange = async (id: string, newRole: string) => {
    setUpdatingId(id)
    try {
      await api.updateEmployeeRole(id, newRole)
      queryClient.invalidateQueries({ queryKey: ['employees'] })
    } catch (err) {
      console.error(err)
      alert('เกิดข้อผิดพลาดในการเปลี่ยนสิทธิ์')
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b px-4 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <a href="/admin" className="text-gray-500 hover:text-line-green bg-gray-100 p-2 rounded-full transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </a>
          <div>
            <h1 className="font-bold text-gray-900 leading-tight">จัดการพนักงาน</h1>
            <p className="text-xs text-gray-500">กำหนดสิทธิ์ Admin / Staff</p>
          </div>
        </div>
      </header>

      <main className="p-4 max-w-4xl mx-auto w-full">
        {isLoading ? (
          <div className="flex justify-center p-12 text-gray-400">
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
        ) : (
          <div className="bg-white border rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 border-b text-sm text-gray-500">
                    <th className="p-4 font-semibold w-16 text-center">โปรไฟล์</th>
                    <th className="p-4 font-semibold">ชื่อพนักงาน (LINE)</th>
                    <th className="p-4 font-semibold w-40">ตำแหน่ง (Role)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {employees.map(emp => (
                    <tr key={emp.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="p-4 flex items-center justify-center">
                        {emp.pictureUrl ? (
                          <img src={emp.pictureUrl} className="w-10 h-10 rounded-full object-cover border border-gray-200" alt="" />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-500 font-bold">
                            {emp.name.charAt(0)}
                          </div>
                        )}
                      </td>
                      <td className="p-4">
                        <p className="font-bold text-gray-800">{emp.name}</p>
                        <p className="text-xs text-gray-400 font-mono mt-0.5">{emp.id.slice(0, 8)}...</p>
                      </td>
                      <td className="p-4">
                        <select
                          className={`border rounded-lg px-3 py-2 text-sm outline-none font-semibold transition-colors disabled:opacity-50 ${
                            emp.role === 'admin' 
                              ? 'bg-blue-50 border-blue-200 text-blue-700' 
                              : 'bg-gray-50 border-gray-200 text-gray-600'
                          }`}
                          value={emp.role}
                          disabled={updatingId === emp.id}
                          onChange={(e) => handleRoleChange(emp.id, e.target.value)}
                        >
                          <option value="admin">Admin</option>
                          <option value="staff">Staff</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                  {employees.length === 0 && (
                    <tr>
                      <td colSpan={3} className="p-8 text-center text-gray-400">ไม่มีข้อมูลพนักงาน</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
