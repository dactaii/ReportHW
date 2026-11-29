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
    // Pick first unused quick emoji as convenient default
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
    <div className="space-y-3">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <Tag className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>
            Đang bật{' '}
            <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
              {rules.filter((r) => r.enabled).length}
            </strong>
            /{rules.length} quy tắc icon đầu tin nhắn
          </span>
        </div>

        {!showEditor && (
          <button type="button" onClick={openAddForm} className="hw-btn-secondary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Thêm quy tắc Icon
          </button>
        )}
      </div>

      {/* Validation Alert */}
      {formError && (
        <div className="flex items-start justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{formError}</span>
          </div>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/50"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Add / Edit Rule Form */}
      {showEditor && (
        <div className="rounded-lg border border-zinc-300 bg-zinc-50/90 p-3.5 dark:border-zinc-700 dark:bg-zinc-950/80">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              {editingId ? 'Chỉnh sửa quy tắc Icon Ads' : 'Thêm quy tắc Icon Ads mới'}
            </p>
            <button
              type="button"
              onClick={closeForm}
              className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* 1-Click Quick Emoji Palette */}
          <div className="mb-3">
            <span className="mb-1.5 block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Chọn nhanh Icon trái tim / trạng thái (1 chạm):
            </span>
            <div className="flex flex-wrap gap-1">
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
                    className={`relative flex h-7 w-7 items-center justify-center rounded border text-sm transition-colors duration-100 ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 ring-1 ring-emerald-600 dark:border-emerald-400 dark:bg-emerald-950/60 dark:ring-emerald-400'
                        : usedByOther
                          ? 'border-zinc-200 bg-zinc-100 opacity-45 dark:border-zinc-800 dark:bg-zinc-900'
                          : 'border-zinc-200 bg-white hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600'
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
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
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
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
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
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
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

          <div className="mt-3 flex items-center justify-end gap-2">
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
        <div className="rounded-md border border-dashed border-zinc-200 bg-zinc-50/50 px-4 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
          Chưa có quy tắc Icon nào. Hãy thêm quy tắc (VD: <span className="font-mono">❤️</span> →{' '}
          <strong>Ads Challenge Video 1</strong>) để nhận diện chính xác 100% nguồn Ads đầu tin nhắn.
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors duration-100 ${
                !rule.enabled ? 'opacity-55' : ''
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="inline-flex h-7 min-w-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 px-2 text-sm dark:border-zinc-700 dark:bg-zinc-800">
                  {rule.marker}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                    {rule.adName}
                  </p>
                  {rule.note && (
                    <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {rule.note}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {/* Clean Toggle Switch */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  onClick={() => handleToggleRule(rule)}
                  title={rule.enabled ? 'Đang bật — nhấn để tạm tắt' : 'Đang tắt — nhấn để bật'}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors duration-150 ${
                    rule.enabled
                      ? 'bg-emerald-600 dark:bg-emerald-500'
                      : 'bg-zinc-300 dark:bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-150 ${
                      rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => openEditForm(rule)}
                  title="Sửa quy tắc"
                  className="rounded p-1 text-zinc-400 transition-colors duration-100 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteRule(rule.id)}
                  title="Xóa quy tắc"
                  className="rounded p-1 text-zinc-400 transition-colors duration-100 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Quick-Test Box ("Thử kiểm tra nhanh") */}
      <div className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/50">
        <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
          <FlaskConical className="h-3.5 w-3.5 text-zinc-400" />
          <span>Thử kiểm tra nhanh câu chào tự động:</span>
        </label>
        <input
          type="text"
          value={sampleGreeting}
          onChange={(e) => setSampleGreeting(e.target.value)}
          placeholder='Dán thử tin nhắn đầu (VD: 🧡Hey Thịnh! If you&apos;re ready to join...)'
          className="hw-input text-xs"
        />

        {liveTestResult && (
          <div className="mt-2 text-xs">
            {liveTestResult.matched ? (
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Khớp chính xác icon <strong>{liveTestResult.matchedMarker}</strong> →{' '}
                  <strong className="underline decoration-emerald-400/60 underline-offset-2">
                    {liveTestResult.adName}
                  </strong>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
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
