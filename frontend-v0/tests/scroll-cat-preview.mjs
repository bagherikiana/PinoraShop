import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const profile = await mkdtemp(join(tmpdir(), 'pinora-cat-edge-'))
const edge = spawn(process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless=new', '--disable-gpu',
  '--no-first-run', '--remote-debugging-port=19327',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: 'ignore' })
let socket

try {
  let tabs
  for (let attempt = 0; attempt < 30 && !tabs; attempt++) {
    try { tabs = await (await fetch('http://127.0.0.1:19327/json')).json() }
    catch { await delay(200) }
  }
  socket = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let id = 0
  function cdp(method, params = {}) {
    const requestId = ++id
    return new Promise((resolve, reject) => {
      function receive(event) {
        const reply = JSON.parse(event.data)
        if (reply.id !== requestId) return
        socket.removeEventListener('message', receive)
        if (reply.error) reject(new Error(reply.error.message))
        else resolve(reply.result)
      }
      socket.addEventListener('message', receive)
      socket.send(JSON.stringify({ id: requestId, method, params }))
    })
  }
  async function evaluate(expression) {
    const result = await cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result.value
  }
  const sample = () => evaluate(`(() => {
    const cat = document.querySelector('.hero__mascot');
    const title = document.querySelector('.hero__title');
    const tint = document.querySelector('.site-pink-tint');
    return { scroll: scrollY, transform: getComputedStyle(cat).transform,
      halo: getComputedStyle(document.querySelector('.hero__halo')).display,
      progress: Number(tint.style.getPropertyValue('--pink-progress')),
      background: getComputedStyle(tint).backgroundImage,
      titleTop: title.getBoundingClientRect().top + scrollY,
      height: document.documentElement.scrollHeight };
  })()`)
  for (const [width, height] of [[1440, 900], [1366, 768], [1024, 768], [390, 844]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 })
    await cdp('Emulation.setEmulatedMedia', { features: [
      { name: 'prefers-reduced-motion', value: 'no-preference' },
      { name: 'prefers-color-scheme', value: 'light' },
    ] })
    await cdp('Page.navigate', { url: process.env.PINORA_TEST_URL ?? 'http://127.0.0.1:18001/store/' })
    for (let attempt = 0; attempt < 40; attempt++) {
      if (await evaluate("!!document.querySelector('.site-pink-tint') && !!document.querySelector('.hero__mascot')")) break
      await delay(250)
    }
    await evaluate("Promise.all([document.fonts.ready, document.querySelector('.hero__mascot').decode()]).then(() => true)")
    await delay(400)
    const start = await sample()
    assert.ok(await evaluate(`(() => {
      const theme = document.querySelector('.header-icon-button--theme').getBoundingClientRect();
      const cart = document.querySelector('.header-icon-button--cart').getBoundingClientRect();
      return theme.left >= 0 && theme.left < cart.left && theme.width >= 44 && theme.height >= 44;
    })()`))
    assert.equal(await evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(29, 20, 28)')
    await evaluate("document.querySelector('button[aria-label=\"فعال‌کردن حالت روشن\"]').click()")
    assert.equal(await evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(255, 247, 242)')
    await evaluate("document.querySelector('button[aria-label=\"فعال‌کردن حالت تاریک\"]').click()")
    assert.equal(await evaluate('getComputedStyle(document.body).backgroundColor'), 'rgb(29, 20, 28)')
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'))
    if (width > 780) {
      assert.equal(await evaluate("getComputedStyle(document.querySelector('.hero__inner')).borderRadius"), '0px')
      assert.ok(await evaluate("(() => { const r = document.querySelector('.hero__inner').getBoundingClientRect(); return r.bottom < innerHeight; })()"))
    }
    const logos = "[...document.querySelectorAll('.brand__logo, .site-footer__logo')].map(img => getComputedStyle(img).animationName)"
    assert.deepEqual(await evaluate(logos), ['pinora-paw-step', 'pinora-paw-step'])
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.brand-wordmark__languages > span')].map(el => [el.textContent, getComputedStyle(el).animationName])"), [['پینورا', 'hero-brand-language'], ['PINORA', 'hero-brand-language']])
    const pattern = "getComputedStyle(document.querySelector('.site-main'), '::after')"
    assert.equal(await evaluate(pattern + '.animationName'), 'pinora-background-paws')
    assert.equal(await evaluate(pattern + '.pointerEvents'), 'none')
    assert.equal(await evaluate(pattern + '.backgroundRepeat'), 'no-repeat, no-repeat')
    assert.equal(await evaluate("!!document.querySelector('.hero__eyebrow')"), false)
    const heroPaw = "getComputedStyle(document.querySelector('.hero__visual'), '::before')"
    assert.equal(await evaluate(heroPaw + '.animationName'), 'pinora-hero-paws')
    const titles = await evaluate(`(() => {
      const spans = [...document.querySelectorAll('.hero__title--bilingual > span')];
      return [1000, 5000].map(time => spans.map(span => {
        const animation = span.getAnimations()[0];
        animation.pause();
        animation.currentTime = time;
        return [span.textContent, Number(getComputedStyle(span).opacity)];
      }));
    })()`)
    assert.deepEqual(titles, [[['PINORA', 1], ['پینورا', 0]], [['PINORA', 0], ['پینورا', 1]]])
    assert.equal(start.transform, 'none')
    assert.equal(start.halo, 'none')
    assert.match(start.background, /radial-gradient/)
    const hero = await evaluate("(() => { const r = document.querySelector('.hero').getBoundingClientRect(); return { top: r.top + scrollY, height: r.height } })()")
    const move = async (position) => {
      await evaluate(`scrollTo({ top: ${Math.round(hero.top + hero.height * position)}, behavior: 'instant' })`)
      await delay(900)
      return sample()
    }
    const first = await move(0.25)
    const second = await move(0.65)
    assert.ok(second.progress > first.progress && first.progress > start.progress)
    assert.notEqual(first.background, second.background)
    assert.equal(second.transform, 'none')
    await delay(350)
    assert.deepEqual(await sample(), second)
    const reversed = await move(0.25)
    assert.ok(reversed.progress < second.progress)
    assert.ok(Math.abs(reversed.progress - first.progress) < 0.02)
    assert.equal(reversed.transform, 'none')
    assert.equal(reversed.titleTop, start.titleTop)
    await evaluate("document.querySelector('.about-grid .mascot').scrollIntoView({block:'center',behavior:'instant'})")
    await delay(400)
    const about = await evaluate("getComputedStyle(document.querySelector('.about-grid .mascot')).transform")
    assert.ok(about !== 'none' && about !== 'matrix(1, 0, 0, 1, 0, 0)')
    await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    const reduced = await move(0.7)
    assert.equal(reduced.transform, 'none')
    assert.equal(reduced.halo, 'none')
    assert.equal(reduced.progress, 0)
    assert.deepEqual(await evaluate(logos), ['none', 'none'])
    assert.equal(await evaluate(pattern + '.animationName'), 'none')
    assert.equal(await evaluate(heroPaw + '.animationName'), 'none')
    assert.deepEqual(await evaluate("[...document.querySelectorAll('.hero__title--bilingual > span')].map(span => [span.getAnimations().length, Number(getComputedStyle(span).opacity)])"), [[0, 1], [0, 1]])
    assert.equal(await evaluate("getComputedStyle(document.querySelector('.about-grid .mascot')).transform"), 'none')
    assert.ok(await evaluate('scrollY > 0'))
    await evaluate("document.querySelector('.site-nav a[href$=\"/products\"]').click()")
    await delay(250)
    assert.ok(await evaluate("location.pathname.endsWith('/products')"))
    assert.equal(await evaluate('scrollY'), 0)
    const root = process.env.PINORA_TEST_URL ?? 'http://127.0.0.1:18001/store/'
    for (const route of ['account?mode=signup', 'cart', 'checkout', 'order-tracking', 'about', 'contact', 'admin']) {
      await cdp('Page.navigate', { url: new URL(route, root).href })
      const selector = route.startsWith('admin') ? '.admin-login' : '.site-header .brand'
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) break
        await delay(150)
      }
      assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), route)
      if (route.startsWith('account')) {
        for (let attempt = 0; attempt < 30; attempt++) {
          if (await evaluate("!!document.querySelector('.customer-account-form [name=password]')")) break
          await delay(150)
        }
        assert.ok(await evaluate(`(() => {
          const form = document.querySelector('.customer-account-form').getBoundingClientRect();
          const password = document.querySelector('.customer-account-form [name=password]').getBoundingClientRect();
          const submit = document.querySelector('.customer-account-form button[type=submit]').getBoundingClientRect();
          return submit.top - password.bottom >= 22
            && Math.abs((submit.left + submit.right - form.left - form.right) / 2) <= 1;
        })()`), 'signup button needs clearance and centering')
      }
      if (!route.startsWith('admin')) assert.ok(await evaluate(`(() => {
        const bounds = [...document.querySelectorAll('.site-header__actions > *')].map(el => el.getBoundingClientRect()).filter(r => r.width > 0);
        return bounds.every((rect, i) => bounds.slice(i + 1).every(other => rect.right <= other.left || other.right <= rect.left));
      })()`), route)
    }
    console.log(`PASS ${width}×${height}: smooth tint, static cat, layout and reduced motion`)
  }
} finally {
  socket?.close()
  edge.kill()
}
