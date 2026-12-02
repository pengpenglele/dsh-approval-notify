# dsh-win-approval-notify

[![npm version](https://img.shields.io/npm/v/dsh-win-approval-notify.svg)](https://www.npmjs.com/package/dsh-win-approval-notify)
[![npm downloads](https://img.shields.io/npm/dm/dsh-win-approval-notify.svg)](https://www.npmjs.com/package/dsh-win-approval-notify)
[![license](https://img.shields.io/npm/l/dsh-win-approval-notify.svg)](./LICENSE)

[中文文档](./README.zh.md) · English

A DeepSeek Harness (DSH) desktop plugin: sends a **native Windows toast notification** when DSH **needs your approval**, is **waiting for your answer / review**, or **finishes a turn** — with the full reason in the notification. Every switch is graphical, on DSH's **Plugins** page, and applies on save — no restart.

- Delivery channel: WinRT toast through Windows PowerShell 5.1; the source shows as **DeepSeek Harness** (AUMID `com.deepseek.dsh`) and lands in the Windows notification center.
- When the DSH window is in the foreground, the plugin skips the banner. When you switch away or minimize the window, notifications use a short banner by default.
- The "session" field shows the **session title** (the workspace folder name when there is no title), never the session id.
- It only listens to session events; it does not register the `approval/request` / `user-questions/request` waterfalls, so it never takes part in approving or answering.
- Every scenario can be turned off independently; the approval scenarios also support a tool-name allowlist.
- **Background tasks (subagents, e.g. dsh-mnemon's memory housekeeping) are not announced by default**; enable them on the settings page if needed.

## Requirements

- Windows 10/11 with `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` present (the WinRT toast projection is only available in PowerShell 5.1).
- **DSH desktop**, profile `desktop`, runtime `0.2.x` (developed on `0.2.1-rc.3`).
- In Windows **Settings → System → Notifications**, allow "DeepSeek Harness" and turn off Focus Assist / Do Not Disturb (on Windows 11 also clear "turn on do not disturb automatically when using full screen").

## Install

### Option 1 — Add it inside DSH (recommended)

1. Open DeepSeek Harness and click **Plugins** in the sidebar.
2. Click **Add plugin**.
3. Enter the package name `dsh-win-approval-notify` (to pin a version, write `dsh-win-approval-notify@0.1.1`) and click **Install**.
4. **Fully quit and restart DeepSeek Harness** once installed.

> If the default install source (the China mirror) cannot find the package yet, switch the install source to the **official npm registry** and install again.

### Option 2 — Command line

Run this in a normal PowerShell window (not DSH's sandboxed terminal):

```powershell
& "<DSH install dir>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add dsh-win-approval-notify
```

### Option 3 — local `link:` for development

Point it at the cloned directory:

```powershell
& "<DSH install dir>\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "link:E:/codeDir/ds_tools/dsh-approval-notify"
```

Then **fully quit and restart DeepSeek Harness** (session history is preserved). `dsh plugin add` installs the dependencies into the profile and adds this package to `dsh.profile.bundles`.

For a local `link:` install, install the dependencies (`@deepseek-ai/schemastery`, `@deepseek-ai/cosmokit`) in this directory first with `pnpm install`; an install from npm brings them along automatically.

To verify it loaded: **Plugins → Installed → dsh-win-approval-notify → row approval-notify**; the row details should show a **Configure** button.

## Configuration

**Plugins → dsh-win-approval-notify → row approval-notify → Configure**. The page has four groups:

| Group | Contents |
| --- | --- |
| What to notify about | approval (+ tool allowlist), questions, plan review, turn finished / errored / blocked / interrupted / limit reached (8 independent switches) |
| Trigger and pacing | background-task switch, per-session cooldown, delayed coalescing, concurrent-notification cap |
| Notification appearance | display duration, silent, title prefix, AUMID, whether to include the full reason / question text |
| Diagnostics | send a test notification per scenario, last result, log paths, debug logging |

The page only writes when you click **Save**; the write goes into the current profile's Cordis patch and takes effect immediately through a volatile config reference (no restart). **Restore defaults** resets the draft only and still needs a Save.

The default values are also written into `cordis.patch.yml`, so the plugin works even if the settings page has never been opened.

## Self-test

1. Open the settings page → Diagnostics → pick a scenario → **Send test notification**. With DSH in the foreground, the page reports that the notification was skipped. Switch away for the live-event test below.
2. Start a task and switch to another application or minimize DSH before the task ends. Windows should show a short banner and dismiss it automatically.
3. You can also verify the channel without DSH, in a normal PowerShell window:

```powershell
$ps = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$task = Join-Path $env:TEMP "dsh-toast-test.json"
'{"title":"Test","body":"Channel OK","appId":"com.deepseek.dsh","duration":"short","silent":false}' | Set-Content $task -Encoding UTF8
& $ps -NoProfile -ExecutionPolicy Bypass `
  -File "$env:USERPROFILE\.dsh\profiles\desktop\node_modules\dsh-win-approval-notify\lib\toast.ps1" `
  -TaskFile $task
```

> Note: a PowerShell process launched inside DSH's sandboxed terminal runs at Low integrity, and Windows rejects WinRT toasts from it (`0x80073D54`). **Run channel self-tests in a normal PowerShell window.**

## Troubleshooting

- **No notification at all**: check that the master switch and the switch for that scenario are both on; the Windows notification master switch; Focus Assist; and whether the app was restarted (the first run after installing always needs a restart).
- **It is in the notification center but no banner appears**: Windows Settings → System → Notifications → find "DeepSeek Harness" → toggle "Show notification banners" off and on again. That rewrites the app's banner switch into the system and has been observed to fix "lands in the center but no banner".
- **Logs**: `%TEMP%\dsh-win-approval-notify\notify.log` records delivery / skip / failure; `%TEMP%\dsh-win-approval-notify\toast-error.log` records the HRESULT when the toast itself fails; `%TEMP%\dsh-win-approval-notify\diag.log` records the notification status the system reports for this app (`Enabled` / empty), which is what to use for banner problems.
- **Toast failed**: look for `toast failed` in the log and check the Windows notification settings or the AUMID in the plugin settings.
- **Background tasks are announced too**: settings page → Trigger and pacing → turn on "Do not notify for background tasks" (on by default). Subagents and dsh-mnemon memory housekeeping count as such.
- **Settings page is missing**: check that the profile was restarted and that the `approval-notify` row is enabled; older DSH versions have no `plugins.row.config` slot, in which case edit `cordis.patch.yml` instead (functionality is unaffected).

## Uninstall

```powershell
& "E:\azml\deepseek\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop remove dsh-win-approval-notify
```

Then restart the app. The plugin is its own bundle row, so removing it does not affect other plugins; override values written by the settings page stop applying along with the row.

## Security

- It makes no network requests and reads no credentials; it writes no files other than the task files / logs under `%TEMP%\dsh-win-approval-notify\`.
- Notification text reaches PowerShell only through a UTF-8 JSON task file and is never spliced into a command line.
- Logs record only the event type, a short session id, the tool name and the outcome — **never the full reason / question text**.
- The diagnostics route accepts loopback requests only and returns non-sensitive status only.

## License

MIT
