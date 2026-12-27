// The page does without all of this: it is then simply in paint from the start.
const $$ = (what, where = document) => [...where.querySelectorAll(what)]
const still = matchMedia('(prefers-reduced-motion: reduce)')
const WHO = ['drum', 'harp', 'flute']                 // bits 0, 1 and 2 of a set of colours, as in the game
let free = 0, hands = false                           // hands: the reader has used the buttons, so scrolling leaves them alone

// ---- The drawing at the top. The game never redraws anything to colour it in: it changes the palette, from a line on the screen up
// and down, 4 lines a frame. This does the same: one picture, eight sets of colours, and only the colours change.
let scene = null
async function drawing() {
  const from = window.QUAVER_SCENE, at = document.querySelector('.scene')
  if (!from || !at || !window.DecompressionStream) return
  const bytes = b => Uint8Array.from(atob(b), c => c.charCodeAt(0))
  const pipe = new Blob([bytes(from.data)]).stream().pipeThrough(new DecompressionStream('deflate'))
  const pic = new Uint8Array(await new Response(pipe).arrayBuffer())
  const { w, h } = from, canvas = document.createElement('canvas'), pen = canvas.getContext('2d')
  canvas.width = w; canvas.height = h
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', at.querySelector('img').alt)
  const sets = from.sets.map(s => { const b = bytes(s), out = new Uint32Array(256); for (let i = 0; i * 3 < b.length; i++) out[i] = 255 << 24 | b[i * 3 + 2] << 16 | b[i * 3 + 1] << 8 | b[i * 3]; return out })
  const lines = (y0, y1, set) => {
    if (y1 <= y0) return
    const im = new ImageData(w, y1 - y0), px = new Uint32Array(im.data.buffer), off = y0 * w
    for (let i = 0; i < px.length; i++) px[i] = sets[set][pic[off + i]]
    pen.putImageData(im, 0, y0)
  }
  const hero = document.querySelector('.hero')
  let shown = 0, going = false
  const sky = set => hero.style.setProperty('--sky', from.sky[set])
  const open = () => {                                // another one freed while the last is opening out waits for it
    if (going || shown === free) return
    const to = free
    if (still.matches) { shown = to; lines(0, h, to); sky(to); return }
    going = true
    let up = 128, down = 128, last = 0
    const step = now => {
      if (now - last >= 19) {                         // 50 steps a second, like the machine
        last = now
        const a = Math.max(0, up - 4), b = Math.min(h, down + 4)
        lines(a, up, to); lines(down, b, to)
        if (!a) sky(to)
        up = a; down = b
      }
      if (up || down < h) return requestAnimationFrame(step)
      shown = to; going = false; open()
    }
    requestAnimationFrame(step)
  }
  lines(0, h, 0); sky(0)
  at.replaceChildren(canvas)
  scene = open
  open()
}

function freed(set) {
  free = set
  WHO.forEach((n, i) => {
    document.body.classList.toggle('has-' + n, !!(set >> i & 1))
    document.querySelector(`.free [data-who="${n}"]`)?.setAttribute('aria-pressed', !!(set >> i & 1))
  })
  scene?.()
  mix()
}

// ---- The band. Four parts of the same 16 bars, recorded from the game (scripts/site_music.py), all started together and going round for
// good: the bass, who is always there, and the three. Freeing one only turns it up, as in the game. Nothing is fetched and nothing
// sounds before a press.
const tune = document.querySelector('.tune'), FROM = .15, LONG = 31.118481      // (each part has a little of the loop again at both ends)
let sound = null, parts = null, playing = false, asked = false
function mix() {
  if (parts) WHO.forEach((n, i) => parts[n].gain.setTargetAtTime(free >> i & 1 ? 1 : 0, sound.currentTime, .02))
}
async function gather() {                             // the four, silent but for the bass
  const names = ['bass', ...WHO], out = sound.createGain(), got = {}
  const takes = await Promise.all(names.map(async n => {
    const r = await fetch(`music/${n}.mp3`)
    if (!r.ok) throw Error(n)
    return sound.decodeAudioData(await r.arrayBuffer())
  }))
  const t = sound.currentTime + .1
  out.gain.value = .8
  out.connect(sound.destination)
  names.forEach((n, i) => {
    const from = sound.createBufferSource(), g = sound.createGain()
    from.buffer = takes[i]; from.loop = true; from.loopStart = FROM; from.loopEnd = FROM + LONG
    g.gain.value = n === 'bass' ? 1 : 0
    from.connect(g).connect(out)
    from.start(t, FROM)
    got[n] = g
  })
  return got
}
let coming = null
async function band(on) {
  asked = true; playing = on
  tune.querySelector('span').textContent = on ? 'Stop the tune' : 'Play the tune'
  try {
    sound ??= new AudioContext()
    if (!on) return void await sound.suspend()
    sound.resume()                                    // (at once, while it still counts as the press)
    parts = await (coming ??= gather())
    mix()
    if (!playing) await sound.suspend()               // (stopped again before it had come)
  } catch {                                           // no tune, then: the colours don't need it
    playing = false; tune.hidden = true
  }
}
if (tune && window.AudioContext) {
  tune.hidden = false
  tune.addEventListener('click', () => band(!playing))
  document.addEventListener('visibilitychange', () => { if (playing) document.hidden ? sound.suspend() : sound.resume() })
}
$$('.free button[data-who]').forEach(b => b.addEventListener('click', () => {
  const bit = 1 << WHO.indexOf(b.dataset.who), first = !asked && !!window.AudioContext
  hands = true
  if (!first || !(free & bit)) freed(free ^ bit)      // (one that scrolling had freed already: the first press is to hear it)
  if (first) band(true)
}))
if (document.querySelector('.scene')) drawing().catch(() => $$('.scene img').forEach(i => i.classList.add('keep')))
if (!window.DecompressionStream) $$('.scene img').forEach(i => i.classList.add('keep'))

// ---- Down the page: a heading, a level and the ground take their colours when you come to them, and an instrument joins at each of
// three places. Nothing goes back.
const seen = new IntersectionObserver(all => all.forEach(e => {
  if (!e.isIntersecting) return
  seen.unobserve(e.target)
  e.target.classList.add('in')
  if (e.target.matches('.pair')) said(e.target)
}), { rootMargin: '0px 0px -18% 0px', threshold: .2 })
$$('.fills, .pair, .ground').forEach(e => still.matches ? (e.classList.add('in'), e.matches('.pair') && said(e)) : seen.observe(e))
const joins = new IntersectionObserver(all => all.forEach(e => {
  if (e.isIntersecting && !hands) freed(free | 1 << WHO.indexOf(e.target.dataset.joins))
}), { rootMargin: '0px 0px -40% 0px' })
$$('[data-joins]').forEach(e => joins.observe(e))

// Which of a level's two pictures shows; only that one can be reached or opened.
function said(pair) {
  const paint = pair.classList.contains('in')
  pair.querySelector('.pencil').tabIndex = paint ? -1 : 0
  pair.querySelector('.paint').tabIndex = paint ? 0 : -1
  const b = pair.parentElement.querySelector('.paint-it')
  if (b) b.textContent = paint ? 'Back to pencil' : 'Paint it'
}
$$('.pair').forEach(said)
$$('.paint-it').forEach(b => b.addEventListener('click', () => {
  const pair = b.parentElement.querySelector('.pair')
  seen.unobserve(pair); pair.classList.toggle('in'); said(pair)
}))

// ---- The lightbox: any .shot opens big; the arrows (or the arrow keys) step through; Esc, the cross or a click beside it closes it.
const shots = $$('.shot'), box = document.querySelector('.lightbox')
if (box) {
  const img = box.querySelector('img'), cap = box.querySelector('figcaption')
  let at = 0
  const show = i => {
    at = (i + shots.length) % shots.length
    img.src = shots[at].href
    img.alt = shots[at].querySelector('img').alt
    img.className = shots[at].querySelector('img').getAttribute('width') === '640' ? 'big' : ''
    cap.textContent = shots[at].dataset.caption
  }
  shots.forEach((a, i) => a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return   // a new tab, as asked
    e.preventDefault(); show(i); box.showModal()
  }))
  box.querySelector('.lb-prev').onclick = () => show(at - 1)
  box.querySelector('.lb-next').onclick = () => show(at + 1)
  box.querySelector('.lb-close').onclick = () => box.close()
  box.addEventListener('click', e => { if (e.target === box || e.target.tagName === 'FIGURE') box.close() })
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') show(at - 1)
    if (e.key === 'ArrowRight') show(at + 1)
  })
}

// Someone who asks for less motion gets the video's poster, and its play button.
const calm = () => $$('video[autoplay]').forEach(v => { if (still.matches) { v.removeAttribute('autoplay'); v.pause(); v.load() } })
calm()
still.addEventListener('change', calm)
