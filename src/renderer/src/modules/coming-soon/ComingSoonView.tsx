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
    : 'Quản lý Hội viên & Gói tập (CRUD)'

  const subtitle = isCheckin
    ? 'Phân hệ điểm danh buổi tập, xếp ca HLV 1-1 & lớp nhóm sẽ mở khóa trong bản cập nhật tiếp theo.'
    : 'Phân hệ hồ sơ hội viên, theo dõi số buổi còn lại, gia hạn gói tập & lịch sử thanh toán.'

  const plannedFeatures = isCheckin
    ? [
        'Điểm danh nhanh hội viên theo số điện thoại hoặc mã QR tại quầy.',
        'Bảng lịch ca dạy PT 1-1 & lớp nhóm Kickboxing theo tuần.',
        'Tự động trừ buổi tập và thống kê công dạy HLV cuối tháng.'
      ]
    : [
        'Thêm/sửa/tra cứu hồ sơ hội viên, gói tập 1 tháng / 3 tháng / PT 1-1.',
        'Cảnh báo tự động hội viên sắp hết buổi hoặc sắp hết hạn gói tập.',
        'Chuyển đổi 1 chạm từ khách hàng "Đã hẹn đến tập" trong Báo cáo Ads thành Hội viên chính thức.'
      ]

  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white p-7 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300">
            <Icon className="h-5 w-5" />
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            <Lock className="h-3 w-3" />
            Coming Soon · v1.2+
          </span>
        </div>

        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          {subtitle}
        </p>

        <div className="mt-5 rounded-md border border-zinc-200 bg-zinc-50/80 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Tính năng đã lên kiến trúc sẵn
          </p>
          <ul className="space-y-2">
            {plannedFeatures.map((feat) => (
              <li
                key={feat}
                className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300"
              >
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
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
            Quay lại Báo cáo Ads Lead
          </button>
        </div>
      </div>
    </div>
  )
}
