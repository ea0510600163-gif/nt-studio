import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    let s = specifier
    if (s.startsWith('@shared/')) s = new URL('../src/shared/' + s.slice('@shared/'.length) + '.ts', import.meta.url).href
    else if (s.startsWith('.') && !/\.(ts|mjs|js|json|cjs)$/.test(s)) s = new URL(s + '.ts', context.parentURL).href
    return nextResolve(s, context)
  }
})
