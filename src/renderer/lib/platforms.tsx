import type { IntegrationId } from '@shared/types'
import { PLATFORMS } from '@shared/integrations'

const images = import.meta.glob<string>('../assets/connector-imgs/*.png', { eager: true, query: '?url', import: 'default' })

export function PlatformIcon({ id, size = 18, className }: { id: IntegrationId; size?: number; className?: string }) {
  const image = images[`../assets/connector-imgs/${id}.png`]
  if (image) {
    return <img aria-hidden draggable={false} src={image} width={Math.round(size * 1.3)} height={Math.round(size * 1.3)} className={['brand-img', className].filter(Boolean).join(' ')} />
  }
  return (
    <span className={['int-mono', className].filter(Boolean).join(' ')} style={{ fontSize: Math.round(size * 0.62) }} aria-hidden>
      {PLATFORMS[id].name.en.charAt(0).toUpperCase()}
    </span>
  )
}

export const platformAccent = (id: IntegrationId): string => PLATFORMS[id].accent
