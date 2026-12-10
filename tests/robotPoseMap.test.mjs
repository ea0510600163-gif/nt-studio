import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { ROBOT_POSES } from '../src/shared/types.ts'
import { ROBOT_ACTION_POSE, ROBOT_CAT_POSE } from '../src/shared/robotPoseMap.ts'

const poses = new Set(ROBOT_POSES)

test('كل قيم خريطتي الوضعيات أسماء وضعيات صالحة', () => {
  for (const [kind, pose] of Object.entries(ROBOT_ACTION_POSE)) assert.ok(poses.has(pose), `${kind} -> ${pose}`)
  for (const [cat, pose] of Object.entries(ROBOT_CAT_POSE)) assert.ok(poses.has(pose), `${cat} -> ${pose}`)
})

test('كل إجراءات أداة الكمبيوتر لها وضعية في الخريطة المشتركة', () => {
  const src = readFileSync(new URL('../src/main/tools/computer.ts', import.meta.url), 'utf8')
  const start = src.indexOf('enum: [', src.indexOf('action: {'))
  const end = src.indexOf(']', start)
  const actions = [...src.slice(start, end).matchAll(/'([a-z_]+)'/g)].map((m) => m[1])
  assert.ok(actions.length >= 36, `عدد الإجراءات ${actions.length}`)
  for (const act of actions) assert.ok(act in ROBOT_ACTION_POSE, `إجراء بلا وضعية: ${act}`)
})

test('كل أداة لها وضعية مفردة أو عبر تصنيفها', () => {
  const meta = readFileSync(new URL('../src/renderer/lib/toolMeta.tsx', import.meta.url), 'utf8')
  const catSeg = meta.slice(meta.indexOf('const CAT'), meta.indexOf('function toolCat'))
  const catKeys = new Set([...catSeg.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]))
  const toolsDir = new URL('../src/main/tools/', import.meta.url)
  const names = []
  for (const f of readdirSync(toolsDir).filter((f) => f.endsWith('.ts'))) {
    const src = readFileSync(new URL(f, toolsDir), 'utf8')
    names.push(...[...src.matchAll(/name:\s*'([a-z_]+)'/g)].map((m) => m[1]))
  }
  assert.ok(names.length >= 57, `عدد الأدوات ${names.length}`)
  for (const name of names) {
    const covered = name in ROBOT_ACTION_POSE || catKeys.has(name) || name.startsWith('browser_') || name.startsWith('preview_')
    assert.ok(covered, `أداة بلا وضعية: ${name}`)
  }
})

test('تصحيحات الربط الدلالي الأساسية ثابتة', () => {
  assert.equal(ROBOT_ACTION_POSE.publish_site, 'globe')
  assert.equal(ROBOT_ACTION_POSE.delete_path, 'trash')
  assert.equal(ROBOT_ACTION_POSE.skill_delete, 'trash')
  assert.equal(ROBOT_ACTION_POSE.spawn_agent, 'agent')
  assert.equal(ROBOT_ACTION_POSE.ask_user, 'pause')
  assert.equal(ROBOT_ACTION_POSE.read_file, 'book')
  assert.equal(ROBOT_ACTION_POSE.list_dir, 'folder')
  assert.equal(ROBOT_ACTION_POSE.repeat_click, 'pointer')
  assert.equal(ROBOT_ACTION_POSE.move_sequence, 'pointer')
  assert.equal(ROBOT_ACTION_POSE.click_sequence, 'pointer')
  assert.equal(ROBOT_ACTION_POSE.ui_map, 'monitor')
  assert.equal(ROBOT_ACTION_POSE.batch, 'monitor')
  assert.equal(ROBOT_ACTION_POSE.minimize_studio, 'hero')
  assert.equal(ROBOT_ACTION_POSE.browser_resize, 'monitor')
  assert.equal(ROBOT_ACTION_POSE.send_process_input, 'keyboard')
  assert.equal(ROBOT_ACTION_POSE.read_process_output, 'terminal')
})
