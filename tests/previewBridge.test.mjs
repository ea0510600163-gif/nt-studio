import test from 'node:test'
import assert from 'node:assert/strict'
import { isLocalUrl } from '../src/shared/trusted.ts'

test('جسر المعاينة: صفحات هذا الجهاز موثوقة', () => {
  const local = [
    'file:///C:/proj/index.html',
    'http://localhost:5173/',
    'https://localhost:8443/app',
    'http://127.0.0.1:3000/a',
    'http://[::1]:8080/',
    'http://192.168.1.20/',
    'http://10.0.0.5:8080/',
    'http://172.16.3.4/',
    'http://172.31.255.254/',
    'http://app.localhost/',
    'http://printer.local/'
  ]
  for (const u of local) assert.equal(isLocalUrl(u), true, u)
})

test('جسر المعاينة: الويب العام وعناوين الانتحال غير موثوقة', () => {
  const remote = [
    'https://example.com/',
    'http://8.8.8.8/',
    'https://github.com/x/y',
    'http://172.32.0.1/',
    'http://127.0.0.1.evil.com/',
    'http://192.168.1.1.evil.com/',
    'about:blank',
    'data:text/html,<b>x</b>',
    'chrome://settings',
    '',
    'not a url'
  ]
  for (const u of remote) assert.equal(isLocalUrl(u), false, u)
})
