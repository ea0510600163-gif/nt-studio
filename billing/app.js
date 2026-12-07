// NT Studio billing page
// Fill these URLs once the Gumroad products exist:
// they are the only values the checkout buttons need.
const CHECKOUT = {
  starter: '',
  plus: '',
  pro: ''
}

const toastEl = document.querySelector('.toast')
let toastTimer = 0

function toast(message) {
  if (!toastEl) return
  toastEl.textContent = message
  toastEl.classList.add('is-visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3200)
}

for (const button of document.querySelectorAll('[data-plan]')) {
  const plan = button.dataset.plan
  const url = CHECKOUT[plan]
  if (url) {
    button.setAttribute('href', url)
    button.setAttribute('target', '_blank')
    button.setAttribute('rel', 'noreferrer')
    button.removeAttribute('data-pending')
  } else {
    button.setAttribute('data-pending', '')
    button.addEventListener('click', (event) => {
      event.preventDefault()
      toast('رابط الدفع لهذه الباقة لم يُفعّل بعد')
    })
  }
}

// Subtle reveal on scroll; fully disabled when the user prefers less motion.
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const revealEls = document.querySelectorAll('.reveal')
if (reduceMotion || !('IntersectionObserver' in window)) {
  revealEls.forEach((el) => el.classList.add('is-in'))
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in')
          observer.unobserve(entry.target)
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
  )
  revealEls.forEach((el) => observer.observe(el))
}
