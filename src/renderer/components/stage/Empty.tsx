import type { LucideIcon } from 'lucide-react'

export default function Empty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <div className="grid h-full place-items-center p-8 text-center text-mute">
      <div><Icon size={22} className="mx-auto mb-3 text-faint" /><p className="max-w-[32ch]">{text}</p></div>
    </div>
  )
}
