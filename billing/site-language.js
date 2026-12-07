export function siteLanguage(labels, onChange) {
  const button = document.getElementById('language')
  let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'ar'
  const text = (key) => labels[key][lang === 'ar' ? 0 : 1]
  function render() {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    document.title = text('title')
    button.textContent = lang === 'ar' ? 'EN' : 'عربي'
    button.lang = lang === 'ar' ? 'en' : 'ar'
    button.setAttribute('aria-label', lang === 'ar' ? 'English' : 'العربية')
    document.querySelectorAll('[data-text]').forEach((node) => { node.textContent = text(node.dataset.text) })
    document.querySelectorAll('[data-label]').forEach((node) => { node.setAttribute('aria-label', text(node.dataset.label)) })
    document.querySelectorAll('[data-local-link]').forEach((node) => {
      const to = new URL(node.href)
      if (lang === 'en') to.searchParams.set('lang', 'en')
      else to.searchParams.delete('lang')
      node.href = to.href
    })
    onChange?.(text)
  }
  button.addEventListener('click', () => {
    lang = lang === 'ar' ? 'en' : 'ar'
    const url = new URL(location.href)
    if (lang === 'en') url.searchParams.set('lang', 'en')
    else url.searchParams.delete('lang')
    history.replaceState(null, '', url)
    render()
  })
  render()
  return text
}
