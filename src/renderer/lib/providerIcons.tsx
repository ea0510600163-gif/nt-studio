import { Code2, Cpu, Plug, Sparkles, type LucideIcon } from 'lucide-react'

const logos = import.meta.glob<string>('../assets/provider-logos/*.svg', { eager: true, query: '?url', import: 'default' })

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
  OpenRouter: { slug: 'openrouter' },
  'OpenCode Go': { slug: 'opencode', tone: 'jade' },
  OpenCode: { slug: 'opencode', tone: 'jade' },
  'CodeCraft API': { slug: 'codecraft', tone: 'jade', fallback: Code2 },
  'DeepAI Code': { slug: 'deepai', tone: 'brass-hi', fallback: Sparkles },
  Cline: { slug: 'cline', tone: 'sky', fallback: Code2 },
  'Kilo Code': { slug: 'kilocode', tone: 'sky', fallback: Code2 },
  'محلي (Ollama)': { slug: 'ollama' },
  'Ollama Cloud': { slug: 'ollama' }
}

export function ProviderIcon({ name }: { name?: string }) {
  const brand = name ? brands[name] ?? brands[name.split(' ·')[0]] : undefined
  const logo = brand && logos[`../assets/provider-logos/${brand.slug}.svg`]
  const Fallback = brand?.fallback ?? Plug

  return (
    <span aria-hidden className="int-icon" style={{ color: `var(--color-${brand?.tone ?? 'ink'})` }}>
      {logo ? <span className="provider-logo" style={{ maskImage: `url("${logo}")` }} /> : <Fallback size={17} />}
    </span>
  )
}
