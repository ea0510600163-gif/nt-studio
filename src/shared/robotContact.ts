const tips: Readonly<Partial<Record<string, { x: number; y: number }>>> = {
  pointer: { x: 42, y: -2 },
  pen: { x: 41, y: 48 }
}

export function robotContact(pose: string) {
  return Object.hasOwn(tips, pose) ? tips[pose] : undefined
}
