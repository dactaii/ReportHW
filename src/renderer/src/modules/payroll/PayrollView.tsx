import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Receipt,
  RefreshCw,
  Settings2,
  Upload,
  Users
} from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  computeEmployeePayroll,
  computePayrollMonthSummary,
  DEFAULT_PAYROLL_CONFIG,
  formatYearMonth,
  type AttendanceCode,
  type ComputedEmployeePayrollRow,
  type PayrollMonthConfig,
  type PayrollPaymentStatus
} from '@shared/payroll-helpers'
import type {
  AttendanceRecord,
  CreateEmployeePayload,
  EmployeeRecord,
  PayrollAdjustmentRecord,
  PayrollExportScope,
  SupabaseConnectionStatus,
  UpdateEmployeePayload,
  UpsertPayrollAdjustmentPayload,
  UpsertPayrollMonthConfigPayload
} from '@shared/types'
import { AttendanceMatrixTab } from './AttendanceMatrixTab'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'
import { EmployeeDirectoryTab } from './EmployeeDirectoryTab'
import { EmployeeFormModal } from './EmployeeFormModal'
import { PayrollAdjustmentModal } from './PayrollAdjustmentModal'
import { PayrollConfigModal } from './PayrollConfigModal'
import { PayrollCsvImportModal } from './PayrollCsvImportModal'
import { PayrollSummaryTab } from './PayrollSummaryTab'
import { PayslipModal } from './PayslipModal'

type PayrollSubTab = 'attendance' | 'payroll' | 'employees'

export function PayrollView({
  supabaseStatus,
  onCopyText,
  onNotify
}: {
  supabaseStatus: SupabaseConnectionStatus
  onCopyText: (label: string, text: string) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const [initYear, initMonth] = todayStr.split('-').map(Number)

  const [year, setYear] = useState(initYear)
  const [month, setMonth] = useState(initMonth)
  const [activeTab, setActiveTab] = useState<PayrollSubTab>('attendance')

  const yearMonth = useMemo(() => formatYearMonth(year, month), [year, month])
  const isCurrentMonth = year === initYear && month === initMonth

  const [employees, setEmployees] = useState<EmployeeRecord[]>([])
  const [records, setRecords] = useState<AttendanceRecord[]>([])
  const [config, setConfig] = useState<PayrollMonthConfig>({
    yearMonth,
    ...DEFAULT_PAYROLL_CONFIG
  })
  const [adjustments, setAdjustments] = useState<PayrollAdjustmentRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [busyBulk, setBusyBulk] = useState(false)
  const [savingModal, setSavingModal] = useState(false)
  const [realtimePulse, setRealtimePulse] = useState(0)

  // Modals
  const [configModalOpen, setConfigModalOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)
  const [adjustmentTargetId, setAdjustmentTargetId] = useState<string | null>(null)
  const [payslipTargetId, setPayslipTargetId] = useState<string | null>(null)
  const [employeeModal, setEmployeeModal] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    employee: EmployeeRecord | null
  }>({ open: false, mode: 'create', employee: null })
  const [confirmDeleteEmp, setConfirmDeleteEmp] = useState<EmployeeRecord | null>(null)

  // Subscribe to payroll realtime updates
  useEffect(() => {
    const off = window.hwApi.onPayrollRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    return () => off()
  }, [])

  const fetchMonthData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await window.hwApi.getPayrollMonthData({ yearMonth })
        if (res.success && res.data) {
          setEmployees(res.data.employees)
          setRecords(res.data.records)
          setConfig(res.data.config)
          setAdjustments(res.data.adjustments)
        } else if (!silent) {
          onNotify('error', 'Không thể tải Bảng chấm công', res.errorMessage)
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [onNotify, yearMonth]
  )

  useEffect(() => {
    void fetchMonthData(false)
  }, [fetchMonthData])

  useEffect(() => {
    if (realtimePulse > 0) {
      void fetchMonthData(true)
    }
  }, [fetchMonthData, realtimePulse])

  // Live computed payroll rows & summary (reacts instantaneously to optimistic cell edits!)
  const { payrollRows, summary } = useMemo(() => {
    const recByEmp = new Map<string, AttendanceRecord[]>()
    for (const r of records) {
      const list = recByEmp.get(r.employeeId)
      if (list) list.push(r)
      else recByEmp.set(r.employeeId, [r])
    }
    const adjByEmp = new Map<string, PayrollAdjustmentRecord>()
    for (const a of adjustments) {
      adjByEmp.set(a.employeeId, a)
    }
    const rows = employees.map((emp) =>
      computeEmployeePayroll(emp, recByEmp.get(emp.id) ?? [], adjByEmp.get(emp.id), config)
    )
    return {
      payrollRows: rows,
      summary: computePayrollMonthSummary(rows)
    }
  }, [adjustments, config, employees, records])

  const handlePrevMonth = (): void => {
    if (month === 1) {
      setYear((y) => y - 1)
      setMonth(12)
    } else {
      setMonth((m) => m - 1)
    }
  }

  const handleNextMonth = (): void => {
    if (month === 12) {
      setYear((y) => y + 1)
      setMonth(1)
    } else {
      setMonth((m) => m + 1)
    }
  }

  const handleGoCurrentMonth = (): void => {
    setYear(initYear)
    setMonth(initMonth)
  }

  // Optimistic cell paint
  const handleSetCell = async (
    employeeId: string,
    workDate: string,
    code: AttendanceCode | ''
  ): Promise<void> => {
    const prevRecords = records
    setRecords((curr) => {
      const filtered = curr.filter(
        (r) => !(r.employeeId === employeeId && r.workDate === workDate)
      )
      if (!code) return filtered
      return [
        ...filtered,
        {
          id: `temp-${employeeId}-${workDate}`,
          employeeId,
          workDate,
          code,
          notes: null,
          updatedBy: null,
          updatedAt: new Date().toISOString()
        }
      ]
    })

    const res = await window.hwApi.upsertAttendanceCell({
      employeeId,
      workDate,
      code: code || null
    })

    if (!res.success) {
      setRecords(prevRecords)
      onNotify('error', 'Lưu ô chấm công thất bại', res.errorMessage)
    } else if (res.data?.record) {
      const saved = res.data.record
      setRecords((curr) =>
        curr.map((r) =>
          r.employeeId === employeeId && r.workDate === workDate ? saved : r
        )
      )
    }
  }

  const handleFillSundaysOff = async (): Promise<void> => {
    setBusyBulk(true)
    try {
      const res = await window.hwApi.bulkFillAttendance({
        yearMonth,
        action: 'fill_sundays_off'
      })
      if (res.success) {
        onNotify(
          'success',
          'Đã điền OFF các ngày Chủ Nhật',
          `Đã điền ${res.data?.affectedCount ?? 0} ô trống.`
        )
        await fetchMonthData(true)
      } else {
        onNotify('error', 'Không thể điền OFF Chủ Nhật', res.errorMessage)
      }
    } finally {
      setBusyBulk(false)
    }
  }

  const handleToggleMonthLock = async (): Promise<void> => {
    const nextLocked = !config.isLocked
    const res = await window.hwApi.upsertPayrollMonthConfig({
      yearMonth,
      standardWorkdays: config.standardWorkdays,
      ot1Rate: config.ot1Rate,
      tc1Rate: config.tc1Rate,
      tc2Rate: config.tc2Rate,
      holidayMultiplier: config.holidayMultiplier,
      isLocked: nextLocked
    })
    if (res.success && res.data) {
      setConfig(res.data)
      onNotify(
        'info',
        nextLocked ? `Đã khóa bảng chấm công ${yearMonth}` : `Đã mở khóa tháng ${yearMonth}`
      )
    } else {
      onNotify('error', 'Không thể đổi trạng thái khóa tháng', res.errorMessage)
    }
  }

  const handleSaveConfig = async (payload: UpsertPayrollMonthConfigPayload): Promise<void> => {
    setSavingModal(true)
    try {
      const res = await window.hwApi.upsertPayrollMonthConfig(payload)
      if (res.success && res.data) {
        setConfig(res.data)
        setConfigModalOpen(false)
        onNotify('success', `Đã lưu định mức lương tháng ${yearMonth}`)
      } else {
        onNotify('error', 'Lưu định mức thất bại', res.errorMessage)
      }
    } finally {
      setSavingModal(false)
    }
  }

  const handleSaveAdjustment = async (payload: UpsertPayrollAdjustmentPayload): Promise<void> => {
    setSavingModal(true)
    try {
      const res = await window.hwApi.upsertPayrollAdjustment(payload)
      if (res.success && res.data) {
        const saved = res.data
        setAdjustments((prev) => {
          const idx = prev.findIndex((a) => a.employeeId === saved.employeeId)
          if (idx === -1) return [...prev, saved]
          const next = [...prev]
          next[idx] = saved
          return next
        })
        setAdjustmentTargetId(null)
        onNotify('success', 'Đã lưu điều chỉnh lương')
      } else {
        onNotify('error', 'Lưu điều chỉnh thất bại', res.errorMessage)
      }
    } finally {
      setSavingModal(false)
    }
  }

  const handleTogglePaid = async (
    row: ComputedEmployeePayrollRow,
    nextStatus: PayrollPaymentStatus
  ): Promise<void> => {
    const res = await window.hwApi.upsertPayrollAdjustment({
      yearMonth,
      employeeId: row.employeeId,
      patch: { paymentStatus: nextStatus }
    })
    if (res.success && res.data) {
      const saved = res.data
      setAdjustments((prev) => {
        const idx = prev.findIndex((a) => a.employeeId === saved.employeeId)
        if (idx === -1) return [...prev, saved]
        const next = [...prev]
        next[idx] = saved
        return next
      })
      onNotify('success', `${row.fullName}: ${nextStatus}`)
    } else {
      onNotify('error', 'Không thể cập nhật trạng thái thanh toán', res.errorMessage)
    }
  }

  const handleMarkAllPaid = async (employeeIds: string[]): Promise<void> => {
    setBusyBulk(true)
    try {
      const res = await window.hwApi.markAllPayrollPaid({ yearMonth, employeeIds })
      if (res.success) {
        onNotify(
          'success',
          `Đã đánh dấu thanh toán cho ${res.data?.updatedCount ?? employeeIds.length} nhân sự`
        )
        await fetchMonthData(true)
      } else {
        onNotify('error', 'Không thể đánh dấu thanh toán hàng loạt', res.errorMessage)
      }
    } finally {
      setBusyBulk(false)
    }
  }

  const handleCreateEmployee = async (payload: CreateEmployeePayload): Promise<void> => {
    setSavingModal(true)
    try {
      const res = await window.hwApi.createEmployee(payload)
      if (res.success && res.data) {
        setEmployees((prev) => [...prev, res.data!])
        setEmployeeModal({ open: false, mode: 'create', employee: null })
        onNotify('success', `Đã thêm nhân sự ${res.data.fullName} (${res.data.empCode})`)
      } else {
        onNotify('error', 'Thêm nhân sự thất bại', res.errorMessage)
      }
    } finally {
      setSavingModal(false)
    }
  }

  const handleUpdateEmployee = async (
    id: string,
    patch: UpdateEmployeePayload
  ): Promise<void> => {
    setSavingModal(true)
    try {
      const res = await window.hwApi.updateEmployee(id, patch)
      if (res.success && res.data) {
        setEmployees((prev) => prev.map((e) => (e.id === id ? res.data! : e)))
        setEmployeeModal({ open: false, mode: 'create', employee: null })
        onNotify('success', `Đã cập nhật hồ sơ ${res.data.fullName}`)
      } else {
        onNotify('error', 'Cập nhật nhân sự thất bại', res.errorMessage)
      }
    } finally {
      setSavingModal(false)
    }
  }

  const handleToggleEmployeeActive = async (emp: EmployeeRecord): Promise<void> => {
    const nextActive = !emp.isActive
    const res = await window.hwApi.toggleEmployeeActive(emp.id, nextActive)
    if (res.success && res.data) {
      setEmployees((prev) => prev.map((e) => (e.id === emp.id ? res.data! : e)))
      onNotify(
        'info',
        nextActive
          ? `Đã kích hoạt lại nhân sự ${emp.fullName}`
          : `Đã chuyển ${emp.fullName} sang Đã nghỉ việc`
      )
    } else {
      onNotify('error', 'Không thể đổi trạng thái nhân sự', res.errorMessage)
    }
  }

  const handleConfirmDeleteEmployee = async (): Promise<void> => {
    const emp = confirmDeleteEmp
    if (!emp) return
    setSavingModal(true)
    try {
      const res = await window.hwApi.deleteEmployee(emp.id)
      if (res.success) {
        setEmployees((prev) => prev.filter((e) => e.id !== emp.id))
        setConfirmDeleteEmp(null)
        onNotify('success', `Đã xóa nhân sự ${emp.fullName}`)
      } else {
        onNotify('error', 'Xóa nhân sự thất bại', res.errorMessage)
      }
    } finally {
      setSavingModal(false)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const scope: PayrollExportScope = activeTab
    const res = await window.hwApi.exportPayrollCsv({ yearMonth, scope })
    if (res.canceled) return
    if (res.success) {
      onNotify('success', `Đã xuất ${res.exportedCount ?? 0} dòng ra CSV`, res.filePath)
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const adjustmentTargetEmployee = adjustmentTargetId
    ? employees.find((e) => e.id === adjustmentTargetId) ?? null
    : null
  const adjustmentTargetRow = adjustmentTargetId
    ? payrollRows.find((r) => r.employeeId === adjustmentTargetId) ?? null
    : null
  const adjustmentTargetRecords = adjustmentTargetId
    ? records.filter((r) => r.employeeId === adjustmentTargetId)
    : []

  const payslipTargetRow = payslipTargetId
    ? payrollRows.find((r) => r.employeeId === payslipTargetId) ?? null
    : null

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Top Workspace Header */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Left: Month Navigator */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={handlePrevMonth}
              title="Tháng trước"
              className="rounded-lg p-1.5 text-[#475569] hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[130px] px-2.5 text-center text-sm font-extrabold text-[#1E293B] tabular-nums dark:text-slate-100">
              Tháng {String(month).padStart(2, '0')} / {year}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              title="Tháng sau"
              className="rounded-lg p-1.5 text-[#475569] hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!isCurrentMonth && (
            <button
              type="button"
              onClick={handleGoCurrentMonth}
              className="hw-btn-secondary px-2.5 py-1.5 text-xs"
            >
              Tháng này
            </button>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchMonthData(false)}
            title={`Làm mới dữ liệu (${supabaseStatus})`}
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Center: 3 Sub-tabs */}
        <div className="inline-flex items-center rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-1 text-xs dark:border-slate-700 dark:bg-slate-800/80">
          <SubTabBtn
            icon={CalendarDays}
            label="Bảng chấm công tháng"
            active={activeTab === 'attendance'}
            onClick={() => setActiveTab('attendance')}
          />
          <SubTabBtn
            icon={Receipt}
            label="Bảng lương & Phiếu lương"
            active={activeTab === 'payroll'}
            onClick={() => setActiveTab('payroll')}
          />
          <SubTabBtn
            icon={Users}
            label={`Thông tin nhân sự (${employees.length})`}
            active={activeTab === 'employees'}
            onClick={() => setActiveTab('employees')}
          />
        </div>

        {/* Right: Config, Export, Import */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setConfigModalOpen(true)}
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
            Cài đặt định mức
          </button>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => setCsvImportOpen(true)}
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Nhập CSV cũ
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {loading && employees.length === 0 ? (
        <div className="hw-card flex flex-1 flex-col items-center justify-center gap-2">
          <Loader2 className="h-6 w-6 animate-spin text-[#1677FF]" />
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Đang tải dữ liệu Bảng chấm công tháng {yearMonth}...
          </p>
        </div>
      ) : (
        <>
          {activeTab === 'attendance' && (
            <AttendanceMatrixTab
              yearMonth={yearMonth}
              payrollRows={payrollRows}
              records={records}
              config={config}
              busyBulk={busyBulk}
              onSetCell={handleSetCell}
              onFillSundaysOff={handleFillSundaysOff}
              onToggleMonthLock={handleToggleMonthLock}
            />
          )}

          {activeTab === 'payroll' && (
            <PayrollSummaryTab
              payrollRows={payrollRows}
              summary={summary}
              config={config}
              markingAllPaid={busyBulk}
              onTogglePaid={handleTogglePaid}
              onMarkAllPaid={handleMarkAllPaid}
              onOpenAdjustment={(row) => setAdjustmentTargetId(row.employeeId)}
              onOpenPayslip={(row) => setPayslipTargetId(row.employeeId)}
            />
          )}

          {activeTab === 'employees' && (
            <EmployeeDirectoryTab
              employees={employees}
              onAdd={() => setEmployeeModal({ open: true, mode: 'create', employee: null })}
              onEdit={(emp) => setEmployeeModal({ open: true, mode: 'edit', employee: emp })}
              onToggleActive={handleToggleEmployeeActive}
              onDelete={async (emp) => {
                setConfirmDeleteEmp(emp)
              }}
              onCopyText={onCopyText}
            />
          )}
        </>
      )}

      {/* Modals */}
      <PayrollConfigModal
        open={configModalOpen}
        config={config}
        saving={savingModal}
        onClose={() => setConfigModalOpen(false)}
        onSave={handleSaveConfig}
      />

      <PayrollAdjustmentModal
        open={Boolean(adjustmentTargetId)}
        yearMonth={yearMonth}
        employee={adjustmentTargetEmployee}
        row={adjustmentTargetRow}
        recordsForEmployee={adjustmentTargetRecords}
        config={config}
        saving={savingModal}
        onClose={() => setAdjustmentTargetId(null)}
        onSave={handleSaveAdjustment}
      />

      <PayslipModal
        open={Boolean(payslipTargetId)}
        yearMonth={yearMonth}
        row={payslipTargetRow}
        config={config}
        onClose={() => setPayslipTargetId(null)}
        onCopyText={onCopyText}
      />

      <EmployeeFormModal
        open={employeeModal.open}
        mode={employeeModal.mode}
        employee={employeeModal.employee}
        saving={savingModal}
        onClose={() => setEmployeeModal({ open: false, mode: 'create', employee: null })}
        onCreate={handleCreateEmployee}
        onUpdate={handleUpdateEmployee}
      />

      <PayrollCsvImportModal
        open={csvImportOpen}
        defaultYearMonth={yearMonth}
        onClose={() => setCsvImportOpen(false)}
        onImported={(res) => {
          onNotify(
            'success',
            'Đã nhập dữ liệu CSV Bảng chấm công',
            `${res.importedEmployees} nhân sự · ${res.importedAttendance} ô công · ${res.importedAdjustments} điều chỉnh lương`
          )
          void fetchMonthData(false)
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteEmp)}
        title="Xác nhận xóa vĩnh viễn nhân sự?"
        description={
          confirmDeleteEmp
            ? `Bạn có chắc muốn xóa vĩnh viễn nhân sự ${confirmDeleteEmp.fullName} (${confirmDeleteEmp.empCode})?\nLưu ý: Toàn bộ lịch sử chấm công & lương của nhân sự này cũng sẽ bị xóa. Nếu nhân sự chỉ nghỉ việc, hãy dùng nút "Nghỉ việc" để giữ lịch sử.`
            : ''
        }
        confirmLabel="Xóa nhân sự"
        busy={savingModal}
        onCancel={() => setConfirmDeleteEmp(null)}
        onConfirm={handleConfirmDeleteEmployee}
      />
    </div>
  )
}

function SubTabBtn({
  icon: Icon,
  label,
  active,
  onClick
}: {
  icon: typeof CalendarDays
  label: string
  active: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition-all ${
        active
          ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-900 dark:text-sky-400'
          : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-100'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </button>
  )
}
