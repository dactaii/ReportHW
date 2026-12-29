import type { AppConfig } from './types'

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'

export const QUICK_AD_MARKER_EMOJIS = [
  '❤️',
  '🧡',
  '💛',
  '💚',
  '💙',
  '💜',
  '🖤',
  '🤍',
  '🤎',
  '🩷',
  '🩵',
  '🩶',
  '🔥',
  '⭐',
  '🎯'
] as const

export const DEFAULT_ADS_MAPPING_HINT = `Quy tắc phân loại Nguồn Ads dự phòng (chỉ áp dụng khi hội thoại KHÔNG khớp Icon đầu tin nhắn):
- Nếu nhãn (label) hội thoại hoặc tin nhắn đầu có từ khóa chiến dịch (VD: "Ads_GiamMo", "Ads_PT11", "Ads_Kickboxing_CoBan", "Ads_HocThu"), ghi đúng tên chiến dịch đó.
- Nếu khách nhắn từ bài quảng cáo ưu đãi tập thử / giảm cân / tự vệ nữ, ghi ngắn gọn tên chiến dịch suy luận (VD: "Ads Tập Thử Kickboxing", "Ads Giảm Mỡ", "Ads PT 1-1").
- Nếu hoàn toàn là khách tự nhiên hoặc không có dấu hiệu quảng cáo, ghi "Organic / Fanpage".`

export const DEFAULT_CUSTOMER_SEGMENT_HINT = `Quy tắc phân loại Loại tệp khách (loai_tep_khach):
- "Giảm cân / Đốt mỡ": khách quan tâm giảm mỡ, vóc dáng, sau sinh, bụng mỡ.
- "Tập PT 1-1": khách hỏi kèm riêng 1-1, lịch linh hoạt theo HLV.
- "Lớp nhóm Kickboxing": khách hỏi lớp cơ bản, lớp tối/sáng theo ca cố định.
- "Trẻ em / Thanh thiếu niên": phụ huynh hỏi lớp cho bé / học sinh.
- "Hỏi giá / Tham khảo": mới hỏi học phí hoặc địa chỉ, chưa nêu mục tiêu rõ.`

export const DEFAULT_APP_CONFIG: AppConfig = {
  systemUserToken: '',
  pageId: '',
  geminiApiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  googleSheetUrl: '',
  worksheetName: 'Leads',
  adMarkerRules: [],
  adsMappingHint: DEFAULT_ADS_MAPPING_HINT,
  customerSegmentHint: DEFAULT_CUSTOMER_SEGMENT_HINT,
  supabaseUrl: '',
  supabaseAnonKey: '',
  theme: 'light',
  minimizeToTray: true,
  enableAutoUpdate: true,
  autoUpdateInitialized: true
}

export const SHEET_EXPORT_HEADERS = [
  'Thời gian tương tác',
  'Tên khách hàng',
  'Số điện thoại',
  'Nguồn Ads',
  'Loại tệp khách',
  'Trạng thái hẹn',
  'Chi tiết lịch hẹn',
  'Tóm tắt AI'
] as const
