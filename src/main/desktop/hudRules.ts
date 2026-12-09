export function hudShouldShow(studioInForeground: boolean, agentActive: boolean): boolean {
  return agentActive || !studioInForeground
}

export interface HudPoint { x: number; y: number }
type Rect = HudPoint & { width: number; height: number }

export const PET_WIDTH = 136
export const PET_HEIGHT = 148
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

export function hudLayout(work: Rect, point: HudPoint, panel: number, reach = false) {
  const body = Math.min(PET_HEIGHT, work.height)
  const width = Math.min(work.width, panel ? 264 : PET_WIDTH)
  const height = Math.min(work.height, body + panel)
  const half = Math.min(work.width, PET_WIDTH) / 2
  const reachHalf = Math.min(half, 26)
  const cx = clamp(point.x, work.x + (reach ? reachHalf : half), work.x + work.width - (reach ? reachHalf : half))
  const cy = clamp(point.y, work.y + body / 2, work.y + work.height - body / 2)
  const panelBelow = cy - work.y < height - body / 2 && cy < work.y + work.height / 2
  const x = Math.round(clamp(cx - width / 2, work.x, work.x + work.width - width))
  const y = Math.round(clamp(cy - body / 2 - (panelBelow ? 0 : height - body), work.y, work.y + work.height - height))
  return { bounds: { x, y, width, height }, centerX: Math.round(cx - x), panelBelow }
}

const TIP_OFFSETS: Record<string, HudPoint> = {
  pen: { x: -12, y: 51 },
  pointer: { x: 41, y: -4 }
}

export function hudTipOffset(pose: string, flipped: boolean): HudPoint {
  const tip = TIP_OFFSETS[pose]
  if (!tip) return { x: 24, y: 22 }
  return { x: flipped ? -tip.x : tip.x, y: tip.y }
}

export function hudTrackingPose(kind: string, explicitPose: string): string {
  if (explicitPose && TIP_OFFSETS[explicitPose]) return explicitPose
  if (kind === 'left_click_drag' || kind === 'drag' || kind === 'left_mouse_down' || kind === 'left_mouse_up') return 'pen'
  if (kind === 'left_click' || kind === 'click' || kind === 'double_click' || kind === 'triple_click' || kind === 'right_click' || kind === 'middle_click' || kind === 'mouse_move') return 'pointer'
  return explicitPose || ''
}

export function entryPoint(work: Rect, home: HudPoint, progress: number): HudPoint {
  const t = clamp(progress, 0, 1)
  const center = { x: work.x + work.width / 2, y: work.y + work.height * 0.44 }
  const landing = t > 0.6
  const u = landing ? (t - 0.6) / 0.4 : t / 0.6
  const ease = u * u * (3 - 2 * u)
  const start = landing ? center : { x: work.x + work.width + PET_WIDTH, y: work.y + work.height * 0.7 }
  const end = landing ? home : center
  return {
    x: start.x + (end.x - start.x) * ease,
    y: start.y + (end.y - start.y) * ease - Math.sin(u * Math.PI) * Math.min(work.height * 0.13, 110)
  }
}
