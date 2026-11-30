import {
  CheckCircle2,
  ClipboardCheck,
  Droplets,
  Lock,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet
} from 'lucide-react'
import type { ModuleId } from '@shared/types'

export type ComingSoonModuleId = Exclude<ModuleId, 'home' | 'ads-report' | 'settings'>

interface ComingSoonMeta {
  icon: typeof UserCheck
  title: string
  subtitle: string
  adminOnly?: boolean
  plannedFeatures: string[]
}

const MODULE_META: Record<ComingSoonModuleId, ComingSoonMeta> = {
  'checkin-schedule': {
    icon: UserCheck,
    title: 'Check-in học viên',
    subtitle:
      'Điểm danh buổi tập hằng ngày tại quầy lễ tân, trừ buổi tự động và kiểm tra trạng thái gói tập tức thì.',
    plannedFeatures: [
      'Tra cứu nhanh học viên theo tên, số điện thoại hoặc mã thẻ để bấm check-in 1 chạm.',
      'Hiển thị số buổi tập còn lại, hạn gói tập và cảnh báo học viên sắp hết buổi.',
      'Lưu lịch sử điểm danh theo từng ca tập lớp nhóm và PT 1-1.'
    ]
  },
  'members-packages': {
    icon: Users,
    title: 'Học viên & Gói tập',
    subtitle:
      'Quản lý hồ sơ học viên tập trung, theo dõi gói tập 1 tháng / 3 tháng / PT 1-1 và lịch sử gia hạn.',
    plannedFeatures: [
      'Thêm, sửa, tìm kiếm hồ sơ học viên kèm mục tiêu tập luyện và HLV phụ trách.',
      'Cảnh báo tự động hội viên sắp hết buổi hoặc sắp đến hạn gia hạn gói.',
      'Chuyển đổi trực tiếp khách "Đã hẹn đến tập" từ Báo cáo Ads thành Học viên chính thức.'
    ]
  },
  'finance-ledger': {
    icon: Wallet,
    title: 'Chi và thu',
    subtitle:
      'Sổ thu chi hằng ngày của phòng tập: ghi nhận thu học phí, bán nước/phụ kiện và các khoản chi vận hành.',
    plannedFeatures: [
      'Ghi nhanh phiếu thu (gói tập, buổi lẻ, nước uống) và phiếu chi (điện nước, thiết bị, quảng cáo).',
      'Phân loại nguồn tiền mặt / chuyển khoản và đối soát quỹ cuối ngày.',
      'Xuất bảng tổng hợp thu chi theo ngày/tháng ra Excel (CSV) hoặc Google Sheets.'
    ]
  },
  'water-inventory': {
    icon: Droplets,
    title: 'Kiểm kê nước',
    subtitle:
      'Theo dõi nhập - xuất - tồn kho nước suối, nước điện giải và đồ uống tại quầy phòng tập.',
    plannedFeatures: [
      'Ghi nhận số lượng bán nước theo ca, nhập thùng mới và kiểm kê tồn kho thực tế.',
      'Cảnh báo tự động khi số lượng tồn kho xuống dưới ngưỡng an toàn.',
      'Tự động đối chiếu chênh lệch tồn kho và doanh thu bán nước trong ngày.'
    ]
  },
  'admin-attendance': {
    icon: ClipboardCheck,
    title: 'Bảng chấm công',
    subtitle:
      'Quản trị lịch trực, số ca dạy PT 1-1 & lớp nhóm của Huấn luyện viên và lễ tân để tính công cuối tháng.',
    adminOnly: true,
    plannedFeatures: [
      'Tổng hợp công trực lễ tân và số buổi dạy theo từng HLV trong tháng.',
      'Phân quyền duyệt công, ghi chú dạy thay / tăng ca và khóa sổ kỳ lương.',
      'Xuất bảng chấm công chuẩn để tính lương & hoa hồng PT.'
    ]
  },
  'admin-revenue': {
    icon: TrendingUp,
    title: 'Doanh thu',
    subtitle:
      'Báo cáo quản trị tổng hợp doanh thu, chi phí vận hành, lợi nhuận ròng và hiệu quả chuyển đổi từ Ads.',
    adminOnly: true,
    plannedFeatures: [
      'So sánh doanh thu theo tháng, cơ cấu gói tập (PT 1-1 vs Lớp nhóm) và tỷ lệ gia hạn.',
      'Tổng hợp chi phí cố định, chi phí Ads và biên lợi nhuận thực tế của phòng tập.',
      'Biểu đồ xu hướng tăng trưởng và báo cáo chốt sổ dành riêng cho chủ phòng tập.'
    ]
  }
}

export function ComingSoonView({
  moduleId,
  onBackToAdsReport
}: {
  moduleId: ComingSoonModuleId
  onBackToAdsReport: (id: ModuleId) => void
}): JSX.Element {
  const meta = MODULE_META[moduleId]
  const Icon = meta.icon

  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="hw-card w-full max-w-lg p-7">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/70 dark:text-sky-400">
            <Icon className="h-5 w-5" />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {meta.adminOnly && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Dành riêng cho Admin
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE8FF] bg-[#EEF5FF] px-3 py-1 text-xs font-bold text-[#0D6EFD] dark:border-sky-800 dark:bg-sky-950 dark:text-sky-300">
              <Lock className="h-3 w-3" />
              Coming Soon · v1.3+
            </span>
          </div>
        </div>

        <h2 className="text-lg font-bold text-[#1E293B] dark:text-slate-100">{meta.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
          {meta.subtitle}
        </p>

        <div className="mt-5 rounded-2xl border border-[#E6ECF5] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-950/60">
          <p className="hw-section-title mb-2.5 text-[#0D6EFD] dark:text-sky-400">
            TÍNH NĂNG ĐÃ LÊN KIẾN TRÚC SẴN
          </p>
          <ul className="space-y-2">
            {meta.plannedFeatures.map((feat) => (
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
            Quay lại Báo cáo Ads
          </button>
        </div>
      </div>
    </div>
  )
}
