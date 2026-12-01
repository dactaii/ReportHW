import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, X } from 'lucide-react'
import { validatePositiveVndAmount } from '@shared/payment-confirmation-helpers'
import {
  REFUND_METHODS,
  REFUND_PAYOUT_STATUSES,
  type RefundMethod,
  type RefundPayoutStatus
} from '@shared/revenue-helpers'
import type {
  CreateRefundVoucherPayload,
  RefundVoucherRecord,
  UpdateRefundVoucherPayload
} from '@shared/types'

export function RefundVoucherModal({
  open,
  mode,
  voucher,
  defaultYearMonth,
  saving,
  onClose,
  onCreate,
  onUpdate
}: {
  open: boolean
  mode: 'create' | 'edit'
  voucher: RefundVoucherRecord | null
  defaultYearMonth: string
  saving: boolean
  onClose: () => void
  onCreate: (payload: CreateRefundVoucherPayload) => Promise<void>
  onUpdate: (id: string, patch: UpdateRefundVoucherPayload) => Promise<void>
}): JSX.Element | null {
  const [enrollmentMonth, setEnrollmentMonth] = useState(defaultYearMonth)
  const [memberCode, setMemberCode] = useState('')
  const [memberName, setMemberName] = useState('')
  const [phone, setPhone] = useState('')
  const [refundAmount, setRefundAmount] = useState('1000000')
  const [refundMethod, setRefundMethod] = useState<RefundMethod>('Hoàn tiền')
  const [payoutStatus, setPayoutStatus] = useState<RefundPayoutStatus>('Chờ chi')
  const [refundDate, setRefundDate] = useState('')
  const [refundMonth, setRefundMonth] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    if (mode === 'edit' && voucher) {
      setEnrollmentMonth(voucher.enrollmentMonth)
      setMemberCode(voucher.memberCode)
      setMemberName(voucher.memberName)
      setPhone(voucher.phone ?? '')
      setRefundAmount(String(voucher.refundAmount))
      setRefundMethod(voucher.refundMethod)
      setPayoutStatus(voucher.payoutStatus)
      setRefundDate(voucher.refundDate ?? '')
      setRefundMonth(voucher.refundMonth ?? '')
      setNotes(voucher.notes ?? '')
    } else {
      setEnrollmentMonth(defaultYearMonth)
      setMemberCode('')
      setMemberName('')
      setPhone('')
      setRefundAmount('1000000')
      setRefundMethod('Hoàn tiền')
      setPayoutStatus('Chờ chi')
      setRefundDate('')
      setRefundMonth('')
      setNotes('')
    }
  }, [defaultYearMonth, mode, open, voucher])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!memberCode.trim() || !memberName.trim()) return
    const validation = validatePositiveVndAmount(
      refundAmount,
      'Số tiền thực thu phải lớn hơn 0 đ'
    )
    if (!validation.valid) {
      setError(validation.error)
      return
    }
    const amt = validation.amount

    if (mode === 'create') {
      await onCreate({
        enrollmentMonth,
        memberCode: memberCode.trim().toUpperCase(),
        memberName: memberName.trim(),
        phone: phone.trim() || null,
        refundAmount: amt,
        refundMethod,
        payoutStatus,
        refundDate: refundDate || null,
        refundMonth: refundMonth || (refundDate ? refundDate.slice(0, 7) : null),
        notes: notes.trim() || null
      })
    } else if (voucher) {
      await onUpdate(voucher.id, {
        enrollmentMonth,
        memberCode: memberCode.trim().toUpperCase(),
        memberName: memberName.trim(),
        phone: phone.trim() || null,
        refundAmount: amt,
        refundMethod,
        payoutStatus,
        refundDate: refundDate || null,
        refundMonth: refundMonth || (refundDate ? refundDate.slice(0, 7) : null),
        notes: notes.trim() || null
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
            {mode === 'create'
              ? 'Tạo phiếu chi hoàn tiền Challenge'
              : `Sửa phiếu chi (${voucher?.voucherCode})`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Mã KH (*)
              </label>
              <input
                type="text"
                required
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value)}
                placeholder="KH0080"
                className="hw-input py-1.5 font-mono text-xs uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Kỳ đăng ký (YYYY-MM)
              </label>
              <input
                type="month"
                required
                value={enrollmentMonth}
                onChange={(e) => setEnrollmentMonth(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Họ và tên (*)
              </label>
              <input
                type="text"
                required
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Số điện thoại
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Số tiền hoàn (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={refundAmount}
                onChange={(e) => {
                  setRefundAmount(e.target.value)
                  if (error) setError(null)
                }}
                className="hw-input py-1.5 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Hình thức
              </label>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as RefundMethod)}
                className="hw-input py-1.5 text-xs"
              >
                {REFUND_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Trạng thái
              </label>
              <select
                value={payoutStatus}
                onChange={(e) => setPayoutStatus(e.target.value as RefundPayoutStatus)}
                className="hw-input py-1.5 text-xs"
              >
                {REFUND_PAYOUT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Ngày hoàn tiền
              </label>
              <input
                type="date"
                value={refundDate}
                onChange={(e) => {
                  setRefundDate(e.target.value)
                  if (e.target.value) setRefundMonth(e.target.value.slice(0, 7))
                }}
                className="hw-input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Tháng hoàn tiền (tính chi phí)
              </label>
              <input
                type="month"
                value={refundMonth}
                onChange={(e) => setRefundMonth(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="STK nhận hoàn tiền, ghi chú..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === 'create' ? 'Tạo phiếu chi' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
