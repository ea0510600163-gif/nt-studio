export type SkillTone = 'sky' | 'coral' | 'jade' | 'brass'

const TONES: SkillTone[] = ['sky', 'coral', 'jade', 'brass']

export const skillTone = (id: string): SkillTone => {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return TONES[Math.abs(hash) % TONES.length]
}

export const skillInitial = (label: string, id: string): string =>
  (label.trim() || id.trim() || '?').charAt(0).toUpperCase()
