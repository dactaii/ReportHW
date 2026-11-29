import { CalendarClock, CheckCircle2, Lock, Users } from 'lucide-react'
import type { ModuleId } from '@shared/types'

export function ComingSoonView({
  moduleId,
  onBackToAdsReport
}: {
  moduleId: 'checkin-schedule' | 'members-packages'
  onBackToAdsReport: (id: ModuleId) => void
}): JSX.Element {
  const isCheckin = moduleId === 'checkin-schedule'
  const Icon = isCheckin ? CalendarClock : Users

  const title = isCheckin
    ? 'Check-in & Lịch dạy Huấn luyện viên'
    : 'Quản lý Học viên & Gói tập (CRUD)'

  const subtitle = isCheckin
    ? 'Phân hệ điểm danh buổi tập, xếp ca HLV 1-1 & lớp nhóm sẽ mở khóa trong bản cập nhật tiếp theo.'
    : 'Phân hệ hồ sơ học viên, theo dõi số buổi còn lại, gia hạn gói tập & lịch sử thanh toán.'

  const plannedFeatures = isCheckin
    ? [
        'Điểm danh nhanh học viên theo số điện thoại hoặc mã QR tại quầy.',
        'Bảng lịch ca dạy PT 1-1 & lớp nhóm Kickboxing theo tuần.',
        'Tự động trừ buổi tập và thống kê công dạy HLV cuối tháng.'
      ]
    : [
        'Thêm/sửa/tra cứu hồ sơ học viên, gói tập 1 tháng / 3 tháng / PT 1-1.',
        'Cảnh báo tự động học viên sắp hết buổi hoặc sắp hết hạn gói tập.',
        'Chuyển đổi 1 chạm từ khách hàng "Đã hẹn đến tập" trong Báo cáo Ads thành Học viên chính thức.'
      ]

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="hw-card w-full max-w-lg p-7">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/70 dark:text-sky-400">
            <Icon className="h-5 w-5" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE8FF] bg-[#EEF5FF] px-3 py-1 text-xs font-bold text-[#0D6EFD] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300">
            <Lock className="h-3 w-3" />
            Coming Soon · v1.3+
          </span>
        </div>

        <h2 className="text-lg font-bold text-[#1E293B] dark:text-slate-100">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
          {subtitle}
        </p>

        <div className="mt-5 rounded-2xl border border-[#E6ECF5] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="hw-section-title mb-2.5 text-[#0D6EFD] dark:text-sky-400">
            TÍNH NĂNG ĐÃ LÊN KIẾN TRÚC SẴN
          </p>
          <ul className="space-y-2">
            {plannedFeatures.map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-2 text-xs font-medium text-[#1E293B] dark:text-slate-300"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={() => onBackToAdsReport('ads-report')}
            className="hw-btn-primary"
          >
            Quay lại Dashboard Ads
          </button>
        </div>
      </div>
    </div>
  )
}
