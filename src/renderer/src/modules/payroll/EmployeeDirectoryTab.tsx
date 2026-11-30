import { useMemo, useState } from 'react'
import {
  Copy,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserX
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { EMPLOYEE_POSITIONS } from '@shared/payroll-helpers'
import type { EmployeeRecord } from '@shared/types'

function getPositionBadgeClass(position: string): string {
  const p = position.toLowerCase()
  if (p.includes('manager')) {
    return 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
  }
  if (p.includes('coach')) {
    return 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
  }
  if (p.includes('supporter')) {
    return 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300'
  }
  if (p.includes('lễ tân')) {
    return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
  }
  if (p.includes('vệ sinh')) {
    return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
  }
  return 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
}

export function EmployeeDirectoryTab({
  employees,
  onAdd,
  onEdit,
  onToggleActive,
  onDelete,
  onCopyText
}: {
  employees: EmployeeRecord[]
  onAdd: () => void
  onEdit: (emp: EmployeeRecord) => void
  onToggleActive: (emp: EmployeeRecord) => Promise<void>
  onDelete: (emp: EmployeeRecord) => Promise<void>
  onCopyText: (label: string, text: string) => void
}): JSX.Element {
  const [query, setQuery] = useState('')
  const [positionFilter, setPositionFilter] = useState<string>('ALL')
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return employees.filter((e) => {
      if (statusFilter === 'active' && !e.isActive) return false
      if (statusFilter === 'inactive' && e.isActive) return false
      if (positionFilter !== 'ALL' && e.position !== positionFilter) return false
      if (!q) return true
      return (
        e.empCode.toLowerCase().includes(q) ||
        e.fullName.toLowerCase().includes(q) ||
        (e.phone ?? '').toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q) ||
        (e.bankAccount ?? '').toLowerCase().includes(q)
      )
    })
  }, [employees, positionFilter, query, statusFilter])

  const totalActiveBaseSalary = useMemo(
    () => employees.filter((e) => e.isActive).reduce((sum, e) => sum + e.baseSalary, 0),
    [employees]
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Filter & Action Toolbar */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-2.5 p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã NV, tên, SĐT, STK..."
              className="hw-input pl-8 text-xs"
            />
          </div>

          <select
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            className="hw-input w-40 text-xs"
          >
            <option value="ALL">Tất cả vị trí</option>
            {EMPLOYEE_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'active' | 'inactive' | 'all')}
            className="hw-input w-40 text-xs"
          >
            <option value="active">Đang làm việc</option>
            <option value="inactive">Đã nghỉ việc</option>
            <option value="all">Tất cả trạng thái</option>
          </select>
        </div>

        <button type="button" onClick={onAdd} className="hw-btn-primary text-xs">
          <Plus className="h-4 w-4" />
          Thêm nhân sự
        </button>
      </div>

      {/* Directory Table */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {filtered.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Không tìm thấy nhân sự phù hợp
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              Thử đổi bộ lọc hoặc bấm &quot;Thêm nhân sự&quot; để tạo hồ sơ mới.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[#64748B] dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left font-bold dark:border-slate-800">
                    Mã NV
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left font-bold dark:border-slate-800">
                    Họ và Tên
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left font-bold dark:border-slate-800">
                    SĐT
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left font-bold dark:border-slate-800">
                    Vị trí
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-right font-bold dark:border-slate-800">
                    Lương tháng (VNĐ)
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left font-bold dark:border-slate-800">
                    Ngân hàng &amp; STK
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-center font-bold dark:border-slate-800">
                    Trạng thái
                  </th>
                  <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-right font-bold dark:border-slate-800">
                    Thao tác
                  </th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((emp) => (
                  <tr
                    key={emp.id}
                    className={`transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40 ${
                      !emp.isActive ? 'opacity-65' : ''
                    }`}
                  >
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 font-mono font-bold text-[#0D6EFD] dark:border-slate-800 dark:text-sky-400">
                      {emp.empCode}
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 dark:border-slate-800">
                      <div className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {emp.fullName}
                      </div>
                      <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                        {[emp.gender, emp.dob].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 dark:border-slate-800">
                      {emp.phone ? (
                        <button
                          type="button"
                          onClick={() => onCopyText('SĐT', emp.phone!)}
                          className="inline-flex items-center gap-1 font-mono text-[#1E293B] hover:text-[#1677FF] dark:text-slate-200 dark:hover:text-sky-400"
                          title="Nhấn để sao chép SĐT"
                        >
                          <span>{emp.phone}</span>
                          <Copy className="h-3 w-3 opacity-50" />
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 dark:border-slate-800">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${getPositionBadgeClass(emp.position)}`}
                      >
                        {emp.position}
                      </span>
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 text-right font-bold tabular-nums text-[#1E293B] dark:border-slate-800 dark:text-slate-100">
                      {formatVnd(emp.baseSalary)}
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 dark:border-slate-800">
                      {emp.bankAccount ? (
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-[#1E293B] dark:text-slate-200">
                              {emp.bankName || 'Ngân hàng'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onCopyText('Số tài khoản', emp.bankAccount!)}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#0D6EFD] hover:bg-blue-100 dark:bg-slate-800 dark:text-sky-300"
                              title="Sao chép STK"
                            >
                              {emp.bankAccount}
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>
                          {emp.bankHolder && (
                            <div className="text-[10.5px] text-[#64748B] dark:text-slate-400">
                              {emp.bankHolder}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 text-center dark:border-slate-800">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          emp.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {emp.isActive ? 'Đang làm việc' : 'Đã nghỉ việc'}
                      </span>
                    </td>
                    <td className="border-b border-[#EEF2F7] px-3 py-2.5 text-right dark:border-slate-800">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(emp)}
                          title="Chỉnh sửa hồ sơ"
                          className="rounded-lg border border-[#DCE4F0] p-1.5 text-[#475569] hover:border-[#1677FF] hover:text-[#1677FF] dark:border-slate-700 dark:text-slate-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleActive(emp)}
                          title={emp.isActive ? 'Đánh dấu nghỉ việc' : 'Kích hoạt làm lại'}
                          className="rounded-lg border border-[#DCE4F0] p-1.5 text-[#475569] hover:border-amber-400 hover:text-amber-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          {emp.isActive ? (
                            <UserX className="h-3.5 w-3.5" />
                          ) : (
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete(emp)}
                          title="Xóa nhân sự"
                          className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer Total Base Salary */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] bg-[#F8FAFC] px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/80">
          <span className="text-[#64748B] dark:text-slate-400">
            Hiển thị <strong>{filtered.length}</strong> / {employees.length} nhân sự (
            {employees.filter((e) => e.isActive).length} đang làm việc)
          </span>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#475569] dark:text-slate-300">
              Tổng quỹ lương cơ bản nhân sự đang làm việc:
            </span>
            <span className="text-sm font-extrabold tabular-nums text-[#0D6EFD] dark:text-sky-400">
              {formatVnd(totalActiveBaseSalary)}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
