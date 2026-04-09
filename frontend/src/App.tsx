import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { StaffApp }      from './pages/StaffApp'
import { AdminDashboard } from './pages/AdminDashboard'
import { JobTypesAdmin }  from './pages/JobTypesAdmin'
import { AdminEmployees } from './pages/AdminEmployees'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/"                element={<StaffApp />} />
        <Route path="/admin"           element={<AdminDashboard />} />
        <Route path="/admin/job-types" element={<JobTypesAdmin />} />
        <Route path="/admin/employees" element={<AdminEmployees />} />
        <Route path="*"                element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
