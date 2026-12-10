import { shell } from 'electron'
import { ROBOT_POSES, type RobotPoseName } from '@shared/types'
import { ROBOT_ACTION_POSE } from '@shared/robotPoseMap'
import { externalUrlVerdict } from '../util/externalUrl'
import { desktopController, type ComputerStepInput } from '../desktop/controller'
import { sleep } from '../util/index'
import { Tool, fail, ok, schema, type ToolContext } from './types'

const poseProperty = {
  type: 'string',
  enum: [...ROBOT_POSES],
  description: 'Robot pose displayed during this action. Leave unset to auto-select the pose for this action.'
}

export const computerTools: Tool[] = [
  {
    name: 'computer',
    phase: 'acting',
    description:
      'Operate the real Windows desktop. Results include a fresh screenshot (physical screen scaled to the ENVIRONMENT image size; red/cyan crosshair = the user physical system cursor, pink corner brackets = the robot hand tip, plus 100px rulers). The robot itself is the agent pointer: its tip glides to every target without moving the user system cursor; mouse_move moves only the robot; clicks/scrolls place the system cursor at the target for a few milliseconds only and restore the user cursor immediately after, without ever dragging it along; drags move the system cursor only during the drag itself and restore the user cursor right after release; if the user grabs their mouse mid-action, the agent yields instantly instead of fighting it; results say which cursor was used. ' +
      'Actions: screenshot, inspect_ui (list interactive UI Automation elements of the active window with role, bounds, enabled state, supported patterns invoke/setValue, current value, and a short-lived element_ref), invoke_element (activate via InvokePattern when supported, without moving the system cursor), set_value (assign a field value via ValuePattern when writable, without typing or Enter), wait_for (wait until an element exists/is enabled/disappears within timeout_ms), left/double/triple/right/middle click, repeat_click (same left click repeated N times with repeat_gap_ms), move_sequence/click_sequence (visit or click up to 24 path points sequentially in ONE call with a small gap between points), mouse_move, left_click_drag (straight or polyline via path:[[x,y],...] up to 12 points), left_mouse_down/up, type (Unicode text with optional clear and submit), key/hold_key, scroll, wait, cursor_position (system cursor position; does not move the hand), zoom (enlarged region crop plus a quantized color grid with a legend mapping each color code to its exact full-screen center coordinate — use it to click canvas swatches/palette colors precisely instead of re-zooming to estimate percentages), batch (up to 25 sequential steps in ONE call with a single final screenshot — strongly preferred for any predictable multi-step sequence such as open app, wait_for, click, type, key, instead of one tool call per step; per-step delay_ms waits before that step, repeat+repeat_gap_ms repeats a step, fast:true skips robot glide/settle waits between steps for macro speed; failures report the step index, repeat index, and how many steps completed), clipboard_read, clipboard_write, open_app (launch any Windows application by name/alias/path, e.g. Paint), open_url, focus_window, list_windows, minimize_studio, restore_studio. ' +
      'target:"visible element label" resolves the element through Windows UI Automation; element_ref comes from the latest inspect_ui and is valid only for that scan and window; coordinate:[x,y] refers to the screenshot pixel space. Results report the execution method, whether the system cursor was used, what could be verified, and timing (find/exec/screenshot/total).',
    schema: schema(
      {
        action: {
          type: 'string',
          enum: [
            'screenshot',
            'inspect_ui',
            'ui_map',
            'invoke_element',
            'set_value',
            'wait_for',
            'left_click',
            'click',
            'double_click',
            'triple_click',
            'right_click',
            'middle_click',
            'repeat_click',
            'move_sequence',
            'click_sequence',
            'mouse_move',
            'left_click_drag',
            'drag',
            'left_mouse_down',
            'left_mouse_up',
            'type',
            'key',
            'hold_key',
            'scroll',
            'wait',
            'cursor_position',
            'zoom',
            'batch',
            'clipboard_read',
            'clipboard_write',
            'open_app',
            'open_url',
            'focus_window',
            'list_windows',
            'minimize_studio',
            'restore_studio'
          ],
          description: 'Desktop action to perform'
        },
        coordinate: {
          type: 'array',
          items: { type: 'number' },
          description: '[x, y] target coordinates in screenshot pixel space'
        },
        target: {
          type: 'string',
          description: 'Optional UI element label/name to target directly via Windows UI Automation using its accessible name. Can be used alone or alongside coordinate:[x,y] as fallback.'
        },
        element_ref: {
          type: 'string',
          description: 'Short-lived reference from the latest inspect_ui output (e.g. "e3-5"), bound to that scan and window. Use for invoke_element/set_value/wait_for when names repeat. A stale ref is refused without executing on any substitute element.'
        },
        value: {
          type: 'string',
          description: 'For action="set_value": the complete value to assign via ValuePattern (no typing, no Enter). Distinct from text used by type.'
        },
        condition: {
          type: 'string',
          enum: ['exists', 'enabled', 'gone'],
          description: 'For action="wait_for": condition to wait for (default "exists")'
        },
        timeout_ms: {
          type: 'number',
          description: 'For action="wait_for": max wait in milliseconds (default 8000, max 60000)'
        },
        window: {
          type: 'string',
          description: 'Optional title/name of the window that must be active before this action (e.g. "chrome", "الرسام").'
        },
        start_coordinate: {
          type: 'array',
          items: { type: 'number' },
          description: '[start_x, start_y] starting coordinates for left_click_drag in screenshot space'
        },
        x: {
          type: 'number',
          description: 'X coordinate in screenshot space — alternative to coordinate[0]'
        },
        y: {
          type: 'number',
          description: 'Y coordinate in screenshot space — alternative to coordinate[1]'
        },
        region: {
          type: 'array',
          items: { type: 'number' },
          description: 'For action="zoom": [x1, y1, x2, y2] region in screenshot space'
        },
        start_x: {
          type: 'number',
          description: 'Start X coordinate for drag in screenshot space'
        },
        start_y: {
          type: 'number',
          description: 'Start Y coordinate for drag in screenshot space'
        },
        text: {
          type: 'string',
          description: 'Text to type (used by action="type", "clipboard_write", and as an instant follow-up after "left_click", "triple_click" or "key" within the same call)'
        },
        key: {
          type: 'string',
          description: 'Key or shortcut to press for action="key" or "hold_key" (e.g. "Return", "Escape", "Tab", "BackSpace", "ctrl+l", "ctrl+s", "ctrl+a", "ctrl+c", "ctrl+v", "alt+tab", "win")'
        },
        clear: {
          type: 'boolean',
          description: 'Select all and clear existing field text (Ctrl+A then Backspace) before typing'
        },
        submit: {
          type: 'boolean',
          description: 'Press Enter automatically after typing or key combo'
        },
        from_zoom: {
          type: 'boolean',
          description: 'Set true when coordinate comes from the last zoom crop so it is mapped back to screen space'
        },
        direction: {
          type: 'string',
          enum: ['up', 'down', 'left', 'right'],
          description: 'Scroll direction for action="scroll"'
        },
        amount: {
          type: 'number',
          description: 'Scroll amount (wheel notches, default 3, max 60) for action="scroll"'
        },
        duration: {
          type: 'number',
          description: 'Duration in seconds for action="wait" (up to 60) or "hold_key"'
        },
        steps: {
          type: 'array',
          items: { type: 'object' },
          description: 'Optional sequence of desktop steps to execute in a single turn (for action="batch"). Each step may carry delay_ms (wait before it), repeat (1-20 executions), repeat_gap_ms (pause between repeats), fast (skip glide/settle waits)'
        },
        delay_ms: {
          type: 'number',
          description: 'For batch steps: wait this many ms before the step (max 60000). For repeat_click: default gap between clicks when repeat_gap_ms is absent'
        },
        repeat: {
          type: 'number',
          description: 'For batch steps: execute this step N times (1-20). For repeat_click: number of clicks (1-20, default 3); amount is also accepted as count'
        },
        repeat_gap_ms: {
          type: 'number',
          description: 'Pause in ms between repeats of a batch step, or between repeat_click clicks (0-5000, default 300 for repeat_click)'
        },
        fast: {
          type: 'boolean',
          description: 'For batch (applies to all steps unless a step overrides): skip robot glide and settle waits between steps for macro speed. The final screenshot still arrives'
        },
        path: {
          type: 'array',
          items: { type: 'array', items: { type: 'number' } },
          description: 'Polyline of [x,y] points in screenshot space. For drag: 2-12 points, first is press point, last is release point (overrides straight interpolation; coordinate may be omitted). For move_sequence/click_sequence: up to 24 sequential points visited/clicked in ONE call with repeat_gap_ms (or delay_ms) pause between points'
        },
        regions: {
          type: 'array',
          items: { type: 'array', items: { type: 'number' } },
          description: 'For zoom or screenshot: multiple [x1,y1,x2,y2] regions (2-6) captured in ONE call and returned as one labeled montage image with a color-grid legend and coordinates per region — instead of one zoom/screenshot call per place'
        },
        thought: {
          type: 'string',
          description: 'Short status line shown to the user in the HUD while this action runs'
        },
        pose: poseProperty,
        app: {
          type: 'string',
          description: 'For open_app: Application name or executable path (e.g. "mspaint", "الرسام", "photoshop", "figma", "notepad", "chrome", "calc", "explorer")'
        },
        url: {
          type: 'string',
          description: 'For open_url: full http(s) link to open directly in the default browser'
        },
        args: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional command-line arguments for open_app'
        },
        window_title: {
          type: 'string',
          description: 'For focus_window: Partial window title or process name to bring to front'
        },
        maximize: {
          type: 'boolean',
          description: 'Maximize the target window when focusing it'
        },
        minimize_studio: {
          type: 'boolean',
          description: 'Minimize NT Studio into the floating desktop mini-HUD so the desktop is unobstructed (default: true)'
        }
      },
      ['action']
    ),
    async run(i, ctx) {
      const conflict = desktopController.startSession(ctx.sessionId)
      if (conflict) return fail(conflict)
      await desktopController.waitWhilePaused(ctx.signal)
      const act = String(i.action)
      if (['open_app', 'open_url', 'focus_window', 'list_windows', 'minimize_studio', 'restore_studio'].includes(act)) {
        return runAppAction(i, ctx, act)
      }

      try {
        const res = await desktopController.executeComputerAction(
          {
            action: String(i.action),
            pose: i.pose,
            coordinate: Array.isArray(i.coordinate) ? [Number(i.coordinate[0]), Number(i.coordinate[1])] : undefined,
            start_coordinate: Array.isArray(i.start_coordinate)
              ? [Number(i.start_coordinate[0]), Number(i.start_coordinate[1])]
              : undefined,
            x: i.x != null ? Number(i.x) : undefined,
            y: i.y != null ? Number(i.y) : undefined,
            start_x: i.start_x != null ? Number(i.start_x) : undefined,
            start_y: i.start_y != null ? Number(i.start_y) : undefined,
            target: i.target != null ? String(i.target) : undefined,
            element_ref: i.element_ref != null ? String(i.element_ref) : undefined,
            value: i.value != null ? String(i.value) : undefined,
            condition: i.condition === 'enabled' || i.condition === 'gone' ? i.condition : i.condition === 'exists' ? 'exists' : undefined,
            timeout_ms: i.timeout_ms != null ? Number(i.timeout_ms) : undefined,
            window: i.window != null ? String(i.window) : undefined,
            region: Array.isArray(i.region) ? i.region.map((n: unknown) => Number(n)) : undefined,
            text: i.text != null ? String(i.text) : undefined,
            key: i.key != null ? String(i.key) : undefined,
            clear: !!i.clear,
            submit: !!i.submit,
            from_zoom: !!i.from_zoom,
            direction: i.direction,
            amount: i.amount != null ? Number(i.amount) : undefined,
            duration: i.duration != null ? Number(i.duration) : undefined,
            steps: Array.isArray(i.steps) ? (i.steps as ComputerStepInput[]) : undefined,
            delay_ms: i.delay_ms != null ? Number(i.delay_ms) : undefined,
            repeat: i.repeat != null ? Number(i.repeat) : undefined,
            repeat_gap_ms: i.repeat_gap_ms != null ? Number(i.repeat_gap_ms) : undefined,
            fast: !!i.fast,
            regions: Array.isArray(i.regions)
              ? (i.regions as unknown[])
                  .filter((r) => Array.isArray(r) && r.length >= 4)
                  .slice(0, 6)
                  .map((r) => (r as unknown[]).slice(0, 4).map((v) => Number(v)) as number[])
                  .filter((r) => r.every((v) => Number.isFinite(v)))
              : undefined,
            path: Array.isArray(i.path)
              ? (i.path as unknown[])
                  .filter((p) => Array.isArray(p) && p.length >= 2)
                  .slice(0, 24)
                  .map((p) => [Number((p as unknown[])[0]), Number((p as unknown[])[1])] as [number, number])
                  .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
              : undefined,
            thought: i.thought != null ? String(i.thought) : undefined
          },
          ctx.signal
        )

        const takeoverNote = desktopController.consumeTakeoverReturned()
          ? '\n⚠ ملاحظة هامة: استلم المستخدم التحكم بالماوس والكيبورد مؤقتاً وأجرى تغييرات على سطح المكتب. افحص اللقطة الجديدة المرفقة بعناية وأعد تقييم الشاشة قبل الخطوة التالية.'
          : ''

        if (res.shot.unchanged) {
          return ok(
            res.summary +
              takeoverNote +
              '\n(الشاشة لم تتغيّر عن اللقطة السابقة — لم تُرفق صورة جديدة، اعتمد على الصورة السابقة.)'
          )
        }

        return ok(res.summary + takeoverNote, [{ mediaType: res.shot.mediaType, data: res.shot.data }])
      } catch (e) {
        return fail(`تعذّر تنفيذ أمر سطح المكتب (${(e as Error).message}). خذ screenshot جديدة للتحقق من حالة الشاشة.`)
      }
    }
  },

  {
    name: 'progress',
    description:
      'Update the task checklist shown in the floating HUD: the plan step titles and which indexes are completed.',
    schema: schema(
      {
        plan: {
          type: 'array',
          items: { type: 'string' },
          description: 'Short plan step titles'
        },
        done: {
          type: 'array',
          items: { type: 'number' },
          description: '0-based indexes of completed steps'
        },
        pose: poseProperty
      },
      ['plan', 'done']
    ),
    async run(i, ctx) {
      const conflict = desktopController.controlConflict(ctx.sessionId)
      if (conflict) return fail(conflict)
      const rawPlan: string[] = Array.isArray(i.plan) ? i.plan.map((s: unknown) => String(s).trim()).filter(Boolean) : []
      const rawDone: number[] = Array.isArray(i.done)
        ? i.done.map((n: unknown) => Number(n)).filter((n: number) => !isNaN(n))
        : []
      if (!rawPlan.length) return fail('أرسل مصفوفة plan تحتوي خطوات العمل.')

      if (i.pose) desktopController.setPose(i.pose as RobotPoseName)
      desktopController.updatePlan(rawPlan, rawDone)

      const doneSet = new Set(rawDone)
      let doingAssigned = false
      const todoItems = rawPlan.map((text: string, idx: number) => {
        const isDone = doneSet.has(idx)
        const status = isDone
          ? ('done' as const)
          : !doingAssigned
            ? ((doingAssigned = true), ('doing' as const))
            : ('pending' as const)
        return { id: String(idx + 1), text, status }
      })
      ctx.setPlan(todoItems)

      return ok(`حُدّثت خطة العمل (${rawDone.length}/${rawPlan.length} مكتمل).`)
    }
  }
]

async function runAppAction(i: Record<string, any>, ctx: ToolContext, act: string) {
  if (i.thought) desktopController.setThought(String(i.thought))
  else {
    const activity: Record<string, string> = {
      open_app: i.app ? `يفتح «${String(i.app).slice(0, 40)}»` : 'يفتح تطبيقاً',
      open_url: 'يفتح الرابط في المتصفح',
      focus_window: i.window_title || i.app ? `يركّز نافذة «${String(i.window_title || i.app).slice(0, 40)}»` : 'يركّز نافذة',
      list_windows: 'يعدّ النوافذ المفتوحة',
      minimize_studio: 'يُصغّر الاستوديو للعمل على سطح المكتب',
      restore_studio: 'يُظهر نافذة الاستوديو'
    }
    desktopController.setThought(activity[act] ?? 'ينفّذ إجراء تطبيق')
  }
  desktopController.setStatus('acting')
  const minStudio = i.minimize_studio !== false
  desktopController.setPose((i.pose as RobotPoseName | undefined) ?? ROBOT_ACTION_POSE[act] ?? 'hero', act)
  if (ctx.signal?.aborted) return fail('أُلغي الإجراء.')
      try {
        if (act === 'list_windows') {
          const wins = await desktopController.listWindows()
          const formatted = wins.length
            ? wins
                .map(
                  (w, idx) =>
                    `${idx + 1}. «${w.title}» (${w.process}, pid=${w.pid}) @ ${w.x},${w.y} ${w.width}×${w.height}${w.minimized ? ' [مصغّرة]' : ''}${w.maximized ? ' [مكبّرة]' : ''}`
                )
                .join('\n')
            : '(لا توجد نوافذ مفتوحة مرئية حالياً)'
          const shot = await desktopController.screenshot(true)
          return ok(`النوافذ المفتوحة على سطح المكتب (${wins.length}):\n${formatted}`, [
            { mediaType: shot.mediaType, data: shot.data }
          ])
        }

        if (act === 'minimize_studio') {
          desktopController.minimizeStudio()
          const shot = await desktopController.screenshot(true)
          return ok('صُغّرت نافذة NT Studio. اللقطة تعرض سطح المكتب بعد التصغير.', [
            { mediaType: shot.mediaType, data: shot.data }
          ])
        }

        if (act === 'restore_studio') {
          desktopController.restoreStudio()
          return ok('أُعيد إظهار نافذة NT Studio.')
        }

        if (act === 'focus_window') {
          const q = String(i.window_title ?? i.app ?? '').trim()
          if (!q) return fail('حدّد window_title للتركيز على النافذة.')
          const res = await desktopController.focusWindow(q, !!i.maximize, minStudio)
          const shot = await desktopController.screenshot(true)
          if (!res.found) {
            return ok(
              `لم يُعثر على نافذة تطابق «${q}». استخدم list_windows لرؤية النوافذ المفتوحة أو open_app لتشغيل البرنامج.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            )
          }
          if (!res.ok) {
            return fail(
              `عُثر على نافذة «${q}» لكنها لم تصبح النافذة النشطة (ويندوز رفض نقل التركيز).\n` +
                `النافذة النشطة الآن فعلاً: «${res.activeTitle || 'سطح المكتب'}»${res.activeProc ? ` (${res.activeProc})` : ''}.\n` +
                'جرّب: انقر داخل النافذة مباشرة عبر computer left_click، أو أعد focus_window.'
            )
          }
          return ok(
            `تم التركيز على «${res.activeTitle || q}»${i.maximize ? ' وتكبيرها' : ''} — تحقق فعلي: النافذة النشطة الآن «${res.activeTitle}»${res.activeProc ? ` (${res.activeProc})` : ''}.`,
            [{ mediaType: shot.mediaType, data: shot.data }]
          )
        }

        if (act === 'open_url') {
          const url = String(i.url ?? '').trim()
          if (!url) return fail('حدّد url: الرابط المطلوب فتحه.')
          const verdict = externalUrlVerdict(url)
          if (!verdict.ok) return fail(`${verdict.reason}: ${url}`)
          const beforeTitle = await desktopController.foregroundTitle()
          try {
            await shell.openExternal(verdict.url)
          } catch (e) {
            return fail(`تعذّر فتح الرابط: ${(e as Error).message}`)
          }
          const openDeadline = Date.now() + 2500
          await sleep(250, ctx.signal).catch(() => {})
          while (Date.now() < openDeadline) {
            if (ctx.signal?.aborted) break
            const t = await desktopController.foregroundTitle()
            if (t && t !== beforeTitle) break
            await sleep(200, ctx.signal).catch(() => {})
          }
          if (ctx.signal?.aborted) return fail('أُلغي فتح الرابط.')
          const shot = await desktopController.screenshot(true)
          return ok(`فُتح الرابط مباشرة في المتصفح: ${url} | النافذة النشطة: «${shot.activeTitle || 'سطح المكتب'}»`, [
            { mediaType: shot.mediaType, data: shot.data }
          ])
        }

        if (act === 'open_app') {
          const appName = String(i.app ?? '').trim()
          if (!appName) return fail('حدّد اسم البرنامج أو مساره في حقل app.')
          const res = await desktopController.launchApplication(
            appName,
            Array.isArray(i.args) ? i.args.map(String) : [],
            minStudio
          )
          if (!res.ok) return fail(res.message)
          const focus = await desktopController.ensureWindowFocus(desktopController.appQueryHint(appName), !!i.maximize, 3, 450)
          const shot = await desktopController.screenshot(true)
          const active = `النافذة النشطة الآن: «${shot.activeTitle || 'سطح المكتب'}»${focus.activeProc ? ` (${focus.activeProc})` : ''}`
          if (!focus.found) {
            return ok(
              `${res.message} | ${active}\nملاحظة: لم تظهر بعد نافذة تطابق «${appName}» — إن كان البرنامج يتأخر بالفتح أعد الفحص بـ screenshot بعد wait قصير.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            )
          }
          if (!focus.ok) {
            return ok(
              `${res.message} | ${active}\nملاحظة: وُجدت نافذة «${appName}» لكن التركيز رفضه ويندوز — انقر داخلها عبر computer left_click أو أعد focus_window.`,
              [{ mediaType: shot.mediaType, data: shot.data }]
            )
          }
          return ok(`${res.message} | تم التركيز الموثّق على «${focus.activeTitle}»${i.maximize ? ' (مكبَّرة)' : ''}`, [
            { mediaType: shot.mediaType, data: shot.data }
          ])
        }

        return fail(`إجراء غير معروف: ${act}`)
      } catch (e) {
        return fail(`تعذّر تنفيذ إجراء التطبيق (${(e as Error).message}).`)
      }
}
