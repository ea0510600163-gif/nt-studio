import type { ComputerAgentStatus, RobotPoseName } from '@shared/types'
import type { ToolCat } from './toolMeta'
import heroImg from '@/assets/robot/hero.png'
import cameraImg from '@/assets/robot/camera.png'
import pointerImg from '@/assets/robot/pointer.png'
import penImg from '@/assets/robot/pen.png'
import keyboardImg from '@/assets/robot/keyboard.png'
import searchImg from '@/assets/robot/search.png'
import thinkingImg from '@/assets/robot/thinking.png'
import monitorImg from '@/assets/robot/monitor.png'
import globeImg from '@/assets/robot/globe.png'
import folderImg from '@/assets/robot/folder.png'
import checklistImg from '@/assets/robot/checklist.png'
import wrenchImg from '@/assets/robot/wrench.png'

export const ROBOT_POSE_IMAGES: Record<RobotPoseName, string> = {
  hero: heroImg,
  camera: cameraImg,
  pointer: pointerImg,
  pen: penImg,
  keyboard: keyboardImg,
  search: searchImg,
  thinking: thinkingImg,
  monitor: monitorImg,
  globe: globeImg,
  folder: folderImg,
  checklist: checklistImg,
  wrench: wrenchImg
}

const ROBOT_ACTION_POSE: Record<string, RobotPoseName> = {
  screenshot: 'camera',
  zoom: 'search',
  inspect_ui: 'monitor',
  cursor_position: 'pointer',
  mouse_move: 'pointer',
  left_click: 'pointer',
  click: 'pointer',
  double_click: 'pointer',
  triple_click: 'pointer',
  right_click: 'pointer',
  middle_click: 'pointer',
  left_click_drag: 'pen',
  drag: 'pen',
  left_mouse_down: 'pen',
  left_mouse_up: 'pen',
  scroll: 'hero',
  type: 'keyboard',
  key: 'keyboard',
  hold_key: 'keyboard',
  clipboard_read: 'keyboard',
  clipboard_write: 'keyboard',
  wait: 'thinking',
  open_app: 'wrench',
  open_url: 'globe',
  focus_window: 'monitor',
  list_windows: 'search',
  restore_studio: 'hero'
}

const ROBOT_CAT_POSE: Record<ToolCat, RobotPoseName> = {
  read: 'search',
  edit: 'pen',
  search: 'search',
  shell: 'wrench',
  preview: 'globe',
  web: 'globe',
  plan: 'checklist',
  project: 'folder',
  memory: 'thinking',
  system: 'wrench',
  agent: 'monitor',
  note: 'hero',
  other: 'hero'
}

export const ROBOT_DIRECTIONAL: ReadonlySet<RobotPoseName> = new Set(['pointer', 'pen', 'thinking', 'monitor', 'folder'])

export function robotPose(input: {
  status: ComputerAgentStatus
  actionKind?: string
  actionPose?: string
  toolCat?: ToolCat | null
}): RobotPoseName {
  if (input.status === 'idle' || input.status === 'done' || input.status === 'error' || input.status === 'paused' || input.status === 'takeover') {
    return 'hero'
  }
  const byAction = input.actionKind ? ROBOT_ACTION_POSE[input.actionKind] : undefined
  if (input.status === 'acting') {
    if (input.actionPose && Object.hasOwn(ROBOT_POSE_IMAGES, input.actionPose)) return input.actionPose as RobotPoseName
    if (byAction) return byAction
    if (input.toolCat) return ROBOT_CAT_POSE[input.toolCat]
    return 'monitor'
  }
  return 'thinking'
}
