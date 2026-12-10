import { Code2, Cpu, Plug, Sparkles, type LucideIcon } from 'lucide-react'

const images = import.meta.glob<string>('../assets/provider-imgs/*.png', { eager: true, query: '?url', import: 'default' })

const brands: Record<string, { slug: string; tone?: string; fallback?: LucideIcon }> = {
  'SubQ Savant': { slug: 'subq', tone: 'sky', fallback: Cpu },
  Madar: { slug: 'madar', tone: 'jade', fallback: Sparkles },
  OpenAI: { slug: 'openai' },
  Anthropic: { slug: 'anthropic', tone: 'coral' },
  DeepSeek: { slug: 'deepseek', tone: 'sky' },
  'DeepSeek (Anthropic)': { slug: 'deepseek', tone: 'sky' },
  'Google Gemini': { slug: 'gemini', tone: 'sky' },
  Grok: { slug: 'grok' },
  Groq: { slug: 'groq', tone: 'coral' },
  Mistral: { slug: 'mistral', tone: 'brass-hi' },
  Meta: { slug: 'meta', tone: 'sky' },
  OpenRouter: { slug: 'openrouter' },
  'OpenCode Go': { slug: 'opencode', tone: 'jade' },
  'OpenCode': { slug: 'opencode', tone: 'jade' },
  'CodeCraft API': { slug: 'codecraft', tone: 'jade', fallback: Code2 },
  'DeepAI Code': { slug: 'deepai', tone: 'brass-hi', fallback: Sparkles },
  'Kilo Code': { slug: 'kilocode', tone: 'sky', fallback: Code2 },
  'محلي (Ollama)': { slug: 'ollama' },
  'Ollama Cloud': { slug: 'ollama' }
}

export function ProviderIcon({ name }: { name?: string }) {
  const brand = name ? brands[name] ?? brands[name.split(' ·')[0]] : undefined
  const image = brand && images[`../assets/provider-imgs/${brand.slug}.png`]
  const Fallback = brand?.fallback ?? Plug

  return (
    <span aria-hidden className="int-icon" style={{ color: `var(--color-${brand?.tone ?? 'ink'})` }}>
      {image ? <img draggable={false} src={image} width={21} height={21} className="brand-img" alt="" /> : <Fallback size={17} />}
    </span>
  )
}
