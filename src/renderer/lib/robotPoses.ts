import type { ComputerAgentStatus, RobotPoseName, ToolCat } from '@shared/types'
import { ROBOT_ACTION_POSE, ROBOT_CAT_POSE } from '@shared/robotPoseMap'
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
import bookImg from '@/assets/robot/book.png'
import checklistImg from '@/assets/robot/checklist.png'
import wrenchImg from '@/assets/robot/wrench.png'
import scrollImg from '@/assets/robot/scroll.png'
import terminalImg from '@/assets/robot/terminal.png'
import trashImg from '@/assets/robot/trash.png'
import agentImg from '@/assets/robot/agent.png'
import pauseImg from '@/assets/robot/pause.png'
import doneImg from '@/assets/robot/done.png'
import alertImg from '@/assets/robot/alert.png'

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
  book: bookImg,
  checklist: checklistImg,
  wrench: wrenchImg,
  scroll: scrollImg,
  terminal: terminalImg,
  trash: trashImg,
  agent: agentImg,
  pause: pauseImg,
  done: doneImg,
  alert: alertImg
}

export const ROBOT_DIRECTIONAL: ReadonlySet<RobotPoseName> = new Set(['pointer', 'pen', 'thinking', 'monitor', 'book'])

const STATUS_POSES: ReadonlySet<string> = new Set(['done', 'pause', 'alert'])

export function robotPose(input: {
  status: ComputerAgentStatus
  actionKind?: string
  actionPose?: string
  toolCat?: ToolCat | null
}): RobotPoseName {
  if (input.status === 'done') return 'done'
  if (input.status === 'paused' || input.status === 'takeover' || input.status === 'waiting') return 'pause'
  if (input.status === 'error') return 'alert'
  if (input.status === 'idle') return 'hero'
  const byAction = input.actionKind ? ROBOT_ACTION_POSE[input.actionKind] : undefined
  if (input.status === 'acting') {
    if (input.actionPose && !STATUS_POSES.has(input.actionPose) && Object.hasOwn(ROBOT_POSE_IMAGES, input.actionPose)) return input.actionPose as RobotPoseName
    if (byAction) return byAction
    if (input.toolCat) return ROBOT_CAT_POSE[input.toolCat]
    return 'monitor'
  }
  return 'thinking'
}
