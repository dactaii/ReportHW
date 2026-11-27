# HW Manager v1.0.0 — Clean Machine & Performance QA Checklist (`QA_CHECKLIST.md`)

Use this verification checklist before cutting a production `v*.*.*` release tag for Windows 10 / 11 (x64).

---

## 1. Clean Windows 10 / 11 VM Verification (Zero Dev Tools Installed)
Test inside a fresh Windows 10 or Windows 11 (x64) Virtual Machine (e.g., Windows Sandbox or Hyper-V) **without** Node.js, Git, Python, or Visual C++ Redistributable pre-installed:

- [ ] **NSIS Installer (`HW-Manager-Setup-1.0.0.exe`):**
  - Installs cleanly under a **Standard User** account with **zero UAC Administrator prompt**.
  - Installs into `%LocalAppData%\Programs\hw-manager\` (never writes to `C:\Program Files\`).
  - Creates Desktop and Start Menu shortcuts with the `HW` icon and launches cleanly.
- [ ] **Portable Executable (`HW-Manager-Portable-1.0.0.exe`):**
  - Launches directly from a folder containing Vietnamese characters & spaces (e.g., `D:\Tài Phan\Phần mềm Phòng Tập\`).
  - Zero missing DLL errors (`VCRUNTIME140.dll`, `ffmpeg.dll`, etc.).
- [ ] **OS-Standard AppData Persistence:**
  - Verify `config.json`, `credentials.json`, and `logs\hw-manager.log` are created strictly inside `%AppData%\hw-manager\`.
  - Verify zero files are written into the application installation directory.

---

## 2. Functional & Edge-Case Verification
- [ ] **First-Launch Onboarding:**
  - With empty `%AppData%\hw-manager\`, launching the app displays the Vietnamese onboarding setup checklist (never a blank screen or crash).
- [ ] **Unicode & Locked File Resilience:**
  - Drag & drop `credentials.json` from a Vietnamese folder path; confirm green validation state showing `client_email` and `project_id`.
  - Export CSV and open directly in Microsoft Excel on Windows; confirm Vietnamese diacritics render cleanly (UTF-8 BOM).
- [ ] **Offline & Mid-Run Disconnect Handling:**
  - Disable Wi-Fi/Ethernet before clicking **Quét báo cáo (`Ctrl+R`)** -> confirm the **Không có kết nối Internet** banner and toast appear within ≤ 3 seconds without crashing.
  - Disable Wi-Fi mid-scan after 2+ conversations are analyzed -> confirm already-analyzed rows remain intact in the preview table.
- [ ] **Cancellation (`Esc` / Hủy):**
  - Press `Esc` during an active AI batch -> confirm immediate cancellation (including during 1.5s pacing or 5s/10s retry backoff) and preservation of all rows analyzed up to that point.
- [ ] **System Tray & Single Instance:**
  - Closing the window (`X`) with *Thu nhỏ xuống khay hệ thống* enabled hides the app to the Windows System Tray; clicking the tray icon restores focus immediately.
  - Launching the `.exe` a second time focuses the existing window rather than spawning duplicate processes.

---

## 3. Long-Idle Memory, CPU & GPU Footprint Check
- [ ] **Baseline Footprint:**
  - Launch packaged app -> open Windows Task Manager -> confirm idle CPU is `0%` and GPU usage is `0%` (no continuous animations or `backdrop-blur` compositing).
- [ ] **4-Hour Idle & Minimize-to-Tray Soak Test:**
  - Run 1 scan batch (20–50 conversations), toggle Log Drawer open/closed, then close to System Tray for 4+ hours.
  - Restore window from Tray -> verify UI responds in `< 100ms`, memory working set stays stable (no unbounded log array growth — ring buffer capped at 300 entries in memory, disk logs capped at `5MB x 3` rotated files).
- [ ] **Secret Redaction Audit:**
  - Open `%AppData%\hw-manager\logs\hw-manager.log` and verify `SYSTEM_USER_TOKEN`, Page Access Token, `GEMINI_API_KEY`, and `private_key` never appear in plaintext (`[REDACTED]`).
