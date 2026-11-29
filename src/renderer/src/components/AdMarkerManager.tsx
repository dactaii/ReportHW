import { useMemo, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X
} from 'lucide-react'
import {
  findDuplicateActiveMarkerRule,
  matchAdMarker,
  normalizeAdMarker,
  validateAdMarkerRuleDraft
} from '@shared/ad-marker'
import { QUICK_AD_MARKER_EMOJIS } from '@shared/defaults'
import type { AdMarkerRule } from '@shared/types'

export function AdMarkerManager({
  rules,
  onChangeRules
}: {
  rules: AdMarkerRule[]
  onChangeRules: (nextRules: AdMarkerRule[]) => void | Promise<void>
}): JSX.Element {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState<boolean>(rules.length === 0)
  const [markerInput, setMarkerInput] = useState<string>('❤️')
  const [adNameInput, setAdNameInput] = useState<string>('')
  const [noteInput, setNoteInput] = useState<string>('')
  const [formError, setFormError] = useState<string | null>(null)
  const [sampleGreeting, setSampleGreeting] = useState<string>('')

  const activeNormalizedSet = useMemo(() => {
    const map = new Map<string, AdMarkerRule>()
    for (const r of rules) {
      if (r.enabled) {
        const norm = normalizeAdMarker(r.marker)
        if (norm) map.set(norm, r)
      }
    }
    return map
  }, [rules])

  const liveTestResult = useMemo(() => {
    if (!sampleGreeting.trim()) return null
    return matchAdMarker([sampleGreeting], rules)
  }, [sampleGreeting, rules])

  const openAddForm = (): void => {
    const unusedEmoji =
      QUICK_AD_MARKER_EMOJIS.find((em) => !activeNormalizedSet.has(normalizeAdMarker(em))) ?? '❤️'
    setEditingId(null)
    setMarkerInput(unusedEmoji)
    setAdNameInput('')
    setNoteInput('')
    setFormError(null)
    setIsAdding(true)
  }

  const openEditForm = (rule: AdMarkerRule): void => {
    setIsAdding(false)
    setEditingId(rule.id)
    setMarkerInput(rule.marker)
    setAdNameInput(rule.adName)
    setNoteInput(rule.note ?? '')
    setFormError(null)
  }

  const closeForm = (): void => {
    setIsAdding(false)
    setEditingId(null)
    setFormError(null)
  }

  const handleSaveRule = (): void => {
    const existingRule = editingId ? rules.find((r) => r.id === editingId) : undefined
    const targetEnabled = existingRule ? existingRule.enabled : true

    const validationErr = validateAdMarkerRuleDraft(
      {
        id: editingId ?? undefined,
        marker: markerInput,
        adName: adNameInput,
        enabled: targetEnabled
      },
      rules
    )

    if (validationErr) {
      setFormError(validationErr)
      return
    }

    const trimmedMarker = markerInput.trim()
    const trimmedAdName = adNameInput.trim()
    const trimmedNote = noteInput.trim()

    if (editingId) {
      const next = rules.map((r) =>
        r.id === editingId
          ? {
              ...r,
              marker: trimmedMarker,
              adName: trimmedAdName,
              note: trimmedNote || undefined
            }
          : r
      )
      void onChangeRules(next)
    } else {
      const newRule: AdMarkerRule = {
        id: `marker-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        marker: trimmedMarker,
        adName: trimmedAdName,
        enabled: true,
        ...(trimmedNote ? { note: trimmedNote } : {})
      }
      void onChangeRules([...rules, newRule])
    }

    closeForm()
  }

  const handleToggleRule = (rule: AdMarkerRule): void => {
    const nextEnabled = !rule.enabled
    if (nextEnabled) {
      const conflict = findDuplicateActiveMarkerRule(rule.marker, rules, rule.id)
      if (conflict) {
        setFormError(
          `Không thể bật "${rule.marker} → ${rule.adName}" vì icon đang trùng với quy tắc "${conflict.marker} → ${conflict.adName}".`
        )
        return
      }
    }
    setFormError(null)
    const next = rules.map((r) => (r.id === rule.id ? { ...r, enabled: nextEnabled } : r))
    void onChangeRules(next)
  }

  const handleDeleteRule = (id: string): void => {
    setFormError(null)
    if (editingId === id) {
      closeForm()
    }
    void onChangeRules(rules.filter((r) => r.id !== id))
  }

  const showEditor = isAdding || editingId !== null
  const normalizedDraftMarker = normalizeAdMarker(markerInput)

  return (
    <div className="space-y-3.5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400">
          <Tag className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
          <span>
            Đang bật{' '}
            <strong className="font-bold text-[#1E293B] dark:text-slate-100">
              {rules.filter((r) => r.enabled).length}
            </strong>
            /{rules.length} quy tắc icon đầu tin nhắn
          </span>
        </div>

        {!showEditor && (
          <button type="button" onClick={openAddForm} className="hw-btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Thêm quy tắc Icon
          </button>
        )}
      </div>

      {/* Validation Alert */}
      {formError && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{formError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="rounded-lg p-0.5 hover:bg-rose-100 dark:hover:bg-rose-900/50"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Add / Edit Rule Form */}
      {showEditor && (
        <div className="rounded-2xl border border-[#DCE4F0] bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-bold text-[#1E293B] dark:text-slate-100">
              {editingId ? 'Chỉnh sửa quy tắc Icon Ads' : 'Thêm quy tắc Icon Ads mới'}
            </p>
            <button
              type="button"
              onClick={closeForm}
              className="rounded-lg p-1 text-slate-400 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 1-Click Quick Emoji Palette */}
          <div className="mb-3">
            <span className="mb-1.5 block text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
              Chọn nhanh Icon trái tim / trạng thái (1 chạm):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_AD_MARKER_EMOJIS.map((emoji) => {
                const norm = normalizeAdMarker(emoji)
                const isSelected = normalizedDraftMarker === norm
                const usedByOther =
                  activeNormalizedSet.has(norm) &&
                  activeNormalizedSet.get(norm)?.id !== editingId

                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      setMarkerInput(emoji)
                      setFormError(null)
                    }}
                    title={
                      usedByOther
                        ? `Đang dùng cho: ${activeNormalizedSet.get(norm)?.adName}`
                        : `Chọn ${emoji}`
                    }
                    className={`relative flex h-8 w-8 items-center justify-center rounded-xl border text-sm transition-colors duration-100 ${
                      isSelected
                        ? 'border-[#1677FF] bg-[#EEF5FF] ring-1 ring-[#1677FF] dark:border-sky-400 dark:bg-sky-950/60 dark:ring-sky-400'
                        : usedByOther
                          ? 'border-slate-200 bg-slate-100 opacity-45 dark:border-slate-800 dark:bg-slate-900'
                          : 'border-[#E6ECF5] bg-[#F8FAFC] hover:border-[#1677FF] hover:bg-white dark:border-slate-800 dark:bg-slate-950 dark:hover:border-slate-600'
                    }`}
                  >
                    <span>{emoji}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Marker + Ad Name + Note Inputs */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-semibold text-[#1E293B] dark:text-slate-300">
                Icon / Ký hiệu đầu
              </label>
              <input
                type="text"
                value={markerInput}
                onChange={(e) => {
                  setMarkerInput(e.target.value)
                  setFormError(null)
                }}
                placeholder="VD: ❤️ hoặc [AD1]"
                className="hw-input text-center text-sm"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] font-semibold text-[#1E293B] dark:text-slate-300">
                Tên bài Ad báo cáo
              </label>
              <input
                type="text"
                value={adNameInput}
                onChange={(e) => {
                  setAdNameInput(e.target.value)
                  setFormError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSaveRule()
                  }
                }}
                placeholder="VD: Ads 7-Day Challenge - Video 1"
                className="hw-input text-xs"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="mb-1 block text-[11px] font-semibold text-[#1E293B] dark:text-slate-300">
                Ghi chú (tùy chọn)
              </label>
              <input
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleSaveRule()
                  }
                }}
                placeholder="VD: Reel HLV Minh"
                className="hw-input text-xs"
              />
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-end gap-2">
            <button type="button" onClick={closeForm} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="button" onClick={handleSaveRule} className="hw-btn-primary text-xs">
              {editingId ? 'Cập nhật quy tắc' : 'Lưu quy tắc Icon'}
            </button>
          </div>
        </div>
      )}

      {/* Existing Rules CRUD List */}
      {rules.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white px-4 py-5 text-center text-xs text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Chưa có quy tắc Icon nào. Hãy thêm quy tắc (VD: <span className="font-mono">❤️</span> →{' '}
          <strong className="text-[#1E293B] dark:text-slate-200">Ads Challenge Video 1</strong>) để
          nhận diện chính xác 100% nguồn Ads đầu tin nhắn.
        </div>
      ) : (
        <div className="divide-y divide-[#EEF2F7] rounded-2xl border border-[#E6ECF5] bg-white shadow-sm dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 text-xs transition-colors duration-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 ${
                !rule.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="inline-flex h-8 min-w-9 shrink-0 items-center justify-center rounded-xl border border-[#DCE8FF] bg-[#EEF5FF] px-2 text-sm dark:border-sky-800 dark:bg-sky-950/60">
                  {rule.marker}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-[#1E293B] dark:text-slate-100">
                    {rule.adName}
                  </p>
                  {rule.note && (
                    <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                      {rule.note}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  onClick={() => handleToggleRule(rule)}
                  title={rule.enabled ? 'Đang bật — nhấn để tạm tắt' : 'Đang tắt — nhấn để bật'}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ${
                    rule.enabled
                      ? 'bg-[#1677FF] dark:bg-sky-500'
                      : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
                      rule.enabled ? 'translate-x-[18px]' : 'translate-x-1'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => openEditForm(rule)}
                  title="Sửa quy tắc"
                  className="rounded-lg p-1 text-slate-400 transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteRule(rule.id)}
                  title="Xóa quy tắc"
                  className="rounded-lg p-1 text-slate-400 transition-colors duration-100 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Quick-Test Box ("Thử kiểm tra nhanh") */}
      <div className="rounded-2xl border border-[#E6ECF5] bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#1E293B] dark:text-slate-300">
          <FlaskConical className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
          <span>Thử kiểm tra nhanh câu chào tự động:</span>
        </label>
        <input
          type="text"
          value={sampleGreeting}
          onChange={(e) => setSampleGreeting(e.target.value)}
          placeholder="Dán thử tin nhắn đầu (VD: 🧡Hey Thịnh! If you're ready to join...)"
          className="hw-input text-xs"
        />

        {liveTestResult && (
          <div className="mt-2.5 text-xs">
            {liveTestResult.matched ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Khớp chính xác icon <strong>{liveTestResult.matchedMarker}</strong> →{' '}
                  <strong className="underline decoration-emerald-400/70 underline-offset-2">
                    {liveTestResult.adName}
                  </strong>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 rounded-xl bg-amber-50/80 px-3 py-1.5 text-[#475569] dark:bg-slate-800 dark:text-slate-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#FFA000]" />
                <span>
                  Không khớp icon đầu tin nhắn nào đang bật → Sẽ phân loại dự phòng bằng{' '}
                  <strong>Gemini AI</strong>.
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
