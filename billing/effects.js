document.documentElement.classList.add('js')

const revealIO = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      entry.target.classList.add('in')
      revealIO.unobserve(entry.target)
    }
  }
}, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' })

function watchReveals(root) {
  const scope = root && root.querySelectorAll ? root : document
  scope.querySelectorAll('.reveal:not(.in)').forEach((el) => revealIO.observe(el))
}

watchReveals()

new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== 1) continue
      if (node.classList && node.classList.contains('reveal')) revealIO.observe(node)
      node.querySelectorAll?.('.reveal:not(.in)').forEach((el) => revealIO.observe(el))
    }
  }
}).observe(document.body, { childList: true, subtree: true })

const bar = document.querySelector('.bar')
addEventListener('scroll', () => {
  bar?.classList.toggle('scrolled', scrollY > 8)
}, { passive: true })

if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.addEventListener('pointermove', (event) => {
    const card = event.target.closest?.('.plan, .feature-grid article')
    if (!card) return
    const rect = card.getBoundingClientRect()
    card.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`)
    card.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`)
  }, { passive: true })
}
