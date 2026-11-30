import { useEffect, useState } from 'react'
import { Save, UserPlus, X } from 'lucide-react'
import { EMPLOYEE_POSITIONS, type EmployeeGender } from '@shared/payroll-helpers'
import type { CreateEmployeePayload, EmployeeRecord, UpdateEmployeePayload } from '@shared/types'

export function EmployeeFormModal({
  open,
  mode,
  employee,
  saving,
  onClose,
  onCreate,
  onUpdate
}: {
  open: boolean
  mode: 'create' | 'edit'
  employee: EmployeeRecord | null
  saving: boolean
  onClose: () => void
  onCreate: (payload: CreateEmployeePayload) => Promise<void>
  onUpdate: (id: string, patch: UpdateEmployeePayload) => Promise<void>
}): JSX.Element | null {
  const [empCode, setEmpCode] = useState('')
  const [fullName, setFullName] = useState('')
  const [dob, setDob] = useState('')
  const [gender, setGender] = useState<EmployeeGender | ''>('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [position, setPosition] = useState<string>('Coach')
  const [baseSalary, setBaseSalary] = useState('0')
  const [hourlyRate, setHourlyRate] = useState('0')
  const [bankName, setBankName] = useState('')
  const [bankAccount, setBankAccount] = useState('')
  const [bankHolder, setBankHolder] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!open) return
    if (mode === 'edit' && employee) {
      setEmpCode(employee.empCode)
      setFullName(employee.fullName)
      setDob(employee.dob ?? '')
      setGender(employee.gender ?? '')
      setPhone(employee.phone ?? '')
      setAddress(employee.address ?? '')
      setPosition(employee.position)
      setBaseSalary(String(employee.baseSalary))
      setHourlyRate(String(employee.hourlyRate))
      setBankName(employee.bankName ?? '')
      setBankAccount(employee.bankAccount ?? '')
      setBankHolder(employee.bankHolder ?? '')
      setIsActive(employee.isActive)
      setNotes(employee.notes ?? '')
    } else {
      setEmpCode('')
      setFullName('')
      setDob('')
      setGender('Nam')
      setPhone('')
      setAddress('')
      setPosition('Coach')
      setBaseSalary('5500000')
      setHourlyRate('0')
      setBankName('')
      setBankAccount('')
      setBankHolder('')
      setIsActive(true)
      setNotes('')
      void window.hwApi.getNextEmployeeCode().then((res) => {
        if (res.success && res.data) {
          setEmpCode(res.data)
        }
      })
    }
  }, [employee, mode, open])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!fullName.trim()) return

    if (mode === 'create') {
      await onCreate({
        empCode: empCode.trim() || undefined,
        fullName: fullName.trim(),
        dob: dob.trim() || null,
        gender: gender || null,
        phone: phone.trim() || null,
        address: address.trim() || null,
        position: position.trim() || 'Coach',
        baseSalary: Math.max(0, Math.round(Number(baseSalary) || 0)),
        hourlyRate: Math.max(0, Math.round(Number(hourlyRate) || 0)),
        bankName: bankName.trim() || null,
        bankAccount: bankAccount.trim() || null,
        bankHolder: bankHolder.trim() || null,
        isActive,
        notes: notes.trim() || null
      })
    } else if (employee) {
      await onUpdate(employee.id, {
        empCode: empCode.trim() || employee.empCode,
        fullName: fullName.trim(),
        dob: dob.trim() || null,
        gender: gender || null,
        phone: phone.trim() || null,
        address: address.trim() || null,
        position: position.trim() || 'Coach',
        baseSalary: Math.max(0, Math.round(Number(baseSalary) || 0)),
        hourlyRate: Math.max(0, Math.round(Number(hourlyRate) || 0)),
        bankName: bankName.trim() || null,
        bankAccount: bankAccount.trim() || null,
        bankHolder: bankHolder.trim() || null,
        isActive,
        notes: notes.trim() || null
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4.5 w-4.5 text-[#1677FF] dark:text-sky-400" />
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              {mode === 'create' ? 'Thêm nhân sự mới' : `Chỉnh sửa nhân sự — ${employee?.empCode}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Basic Info */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Mã NV *
              </label>
              <input
                type="text"
                value={empCode}
                onChange={(e) => setEmpCode(e.target.value)}
                placeholder="NV001"
                className="hw-input font-mono uppercase"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Họ và Tên *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
                className="hw-input"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Vị trí / Chức vụ *
              </label>
              <input
                list="hw-employee-positions"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="hw-input"
                required
              />
              <datalist id="hw-employee-positions">
                {EMPLOYEE_POSITIONS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Giới tính
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as EmployeeGender | '')}
                className="hw-input"
              >
                <option value="">— Chọn —</option>
                <option value="Nam">Nam</option>
                <option value="Nữ">Nữ</option>
                <option value="Khác">Khác</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Năm sinh / Ngày sinh
              </label>
              <input
                type="text"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                placeholder="1996 hoặc 1986-12-30"
                className="hw-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Số điện thoại
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0912345678"
                className="hw-input font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Địa chỉ
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Địa chỉ liên hệ..."
                className="hw-input"
              />
            </div>
          </div>

          {/* Salary */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/30 p-3.5 sm:grid-cols-2 dark:border-emerald-900/50 dark:bg-emerald-950/20">
            <div>
              <label className="mb-1 block text-xs font-bold text-emerald-800 dark:text-emerald-300">
                Lương tháng thỏa thuận (VNĐ) *
              </label>
              <input
                type="number"
                min={0}
                step={100000}
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Lương theo giờ (VNĐ, tùy chọn)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="hw-input tabular-nums"
              />
            </div>
          </div>

          {/* Bank Info */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#DCE8FF] bg-[#F8FAFF] p-3.5 sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-900/60">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Ngân hàng
              </label>
              <input
                type="text"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="MB Bank, Techcombank..."
                className="hw-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Số tài khoản
              </label>
              <input
                type="text"
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value)}
                placeholder="1903..."
                className="hw-input font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Tên chủ tài khoản
              </label>
              <input
                type="text"
                value={bankHolder}
                onChange={(e) => setBankHolder(e.target.value)}
                placeholder="NGUYEN VAN A"
                className="hw-input uppercase"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#1E293B] dark:text-slate-200">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#1677FF]"
              />
              Đang làm việc (hiện trên bảng chấm công các tháng mới)
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú nhân sự..."
              className="hw-input"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : mode === 'create' ? 'Thêm nhân sự' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
