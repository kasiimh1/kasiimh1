import { readFile, writeFile } from 'node:fs/promises'

const LOGIN = 'kasiimh1'
const DOTS = 1000
const [W, H] = [138, 46]
const FLOOR = 36
const WAVES = 28
const SIZE = 0.86

const LOOP = 18
const FRAMES = 10

const THEMES = {
  dark: { inks: ['#4aa3ff', '#ffd43b', '#ff9f43', '#ff5c6c', '#b07cff'], rest: '#c3cfdd', text: '#f0f6fc', grid: '#fff' },
  light: { inks: ['#1f74ff', '#f2b200', '#f2700f', '#e5304b', '#7b3ff2'], rest: '#8593a3', text: '#1f2328', grid: '#000' },
}

async function fetchProfile() {
  const query = `query($login: String!) { user(login: $login) {
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC) {
      pageInfo { hasNextPage }
      nodes { isFork stargazerCount languages(first: 100) { edges { size node { name } } } }
    } } }`
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}` },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  })
  const { data, errors, message } = await res.json()
  if (!data?.user) throw new Error(`GitHub said no: ${message ?? JSON.stringify(errors)}`)
  const { nodes, pageInfo } = data.user.repositories
  if (pageInfo.hasNextPage) throw new Error('More than 100 repos: this query needs paging')

  const bytes = new Map()
  for (const repo of nodes.filter((r) => !r.isFork))
    for (const { size, node } of repo.languages.edges) bytes.set(node.name, (bytes.get(node.name) ?? 0) + size)
  return { stars: nodes.reduce((n, r) => n + r.stargazerCount, 0), bytes }
}

function shareOut(bytes) {
  const ranked = [...bytes].sort((a, b) => b[1] - a[1])
  const groups = ranked.slice(0, 5).map(([name, size]) => ({ name, size }))
  const others = ranked.slice(5)
  if (others.length) groups.push({ name: `${others.length} more`, size: others.reduce((n, [, size]) => n + size, 0), rest: true })
  const total = groups.reduce((n, g) => n + g.size, 0)
  const exact = (g) => (g.size / total) * DOTS
  for (const g of groups) {
    g.dots = Math.floor(exact(g))
    g.share = `${Math.round(exact(g) / (DOTS / 100))}%`
  }
  const spare = DOTS - groups.reduce((n, g) => n + g.dots, 0)
  for (const g of [...groups].sort((a, b) => (exact(b) % 1) - (exact(a) % 1)).slice(0, spare)) g.dots++
  return groups
}

const line = (...p) => Array.from({ length: p.length / 2 - 1 }, (_, i) => p.slice(i * 2, i * 2 + 4))
const arc = (cx, cy, rx, ry, from, to) => {
  const at = (deg) => [cx + rx * Math.cos((deg * Math.PI) / 180), cy + ry * Math.sin((deg * Math.PI) / 180)]
  return line(...Array.from({ length: 41 }, (_, i) => at(from + ((to - from) * i) / 40)).flat())
}

const LETTERS = {
  k: [14, [line(1, 1, 1, 26), line(2, 20.4, 11.4, 11), line(5.6, 17.6, 12, 26)]],
  a: [16, [arc(7.3, 18.5, 6.3, 7.5, 0, 360), line(14, 11, 14, 26)]],
  s: [13, [arc(6, 14.75, 4.8, 3.75, -28, -270), arc(6, 22.25, 5, 3.75, -90, 155)]],
  i: [3, [line(1, 11, 1, 26), line(1, 4.5, 1, 4.5)]],
  m: [25, [line(1, 11, 1, 26), arc(6.5, 16.5, 5.5, 5.5, 180, 360), line(12, 16.5, 12, 26), arc(17.5, 16.5, 5.5, 5.5, 180, 360), line(23, 16.5, 23, 26)]],
  h: [15, [line(1, 1, 1, 26), arc(7, 17, 6, 6, 180, 360), line(13, 17, 13, 26)]],
  1: [9, [line(7, 26, 7, 1, 1.6, 6)]],
}
const DIGITS = [
  [arc(8, 8.5, 6.5, 6.5, 180, 360), line(14.5, 8.5, 14.5, 18.5), arc(8, 18.5, 6.5, 6.5, 0, 180), line(1.5, 18.5, 1.5, 8.5)],
  [line(9, 25, 9, 2, 3, 7.5)],
  [arc(8, 8.5, 6.5, 6.5, 190, 380), line(14, 11, 1.8, 25, 14.6, 25)],
  [arc(7.6, 7.9, 5.9, 5.9, 200, 450), arc(7.4, 19, 6.7, 6.1, -90, 160)],
  [line(11.5, 25, 11.5, 2, 1, 18.6, 15.5, 18.6)],
  [line(13.6, 2, 3.4, 2, 2.4, 12.4), arc(7.7, 17.4, 6.8, 7.6, -140, 150)],
  [arc(8, 18, 6.5, 7, 0, 360), line(2.2, 15, 10.4, 2)],
  [line(1.6, 2, 14.4, 2, 5.6, 25)],
  [arc(8, 7.7, 5.6, 5.7, 0, 360), arc(8, 19.2, 6.5, 5.9, 0, 360)],
  [arc(8, 9, 6.5, 7, 0, 360), line(13.8, 12, 5.6, 25)],
]

const GRID = Array.from({ length: W * H }, (_, i) => [i % W, Math.floor(i / W)])
const place = (strokes, dx, dy) => strokes.flat().map(([a, b, c, d]) => [a + dx, b + dy, c + dx, d + dy])
const distance = ([x, y], [a, b, c, d]) => {
  const [u, v] = [c - a, d - b]
  const t = Math.max(0, Math.min(1, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1)))
  return Math.hypot(x - a - t * u, y - b - t * v)
}
const near = (lines, reach) => GRID.filter((p) => lines.some((l) => distance(p, l) <= reach))

function nameCells() {
  let x = 6
  return near([...LOGIN].flatMap((c) => {
    const [width, strokes] = LETTERS[c]
    x += width + 4
    return place(strokes, x - width - 4, FLOOR - 27)
  }), 1.42)
}

function starCells(cx, cy, radius) {
  const tips = Array.from({ length: 10 }, (_, i) => {
    const [angle, r] = [(i * 36 - 90) * (Math.PI / 180), i % 2 ? radius * 0.46 : radius]
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)]
  })
  const sides = tips.map((tip, i) => [...tip, ...tips[(i + 1) % 10]])
  const inside = ([x, y]) => sides.filter(([a, b, c, d]) => b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a).length % 2
  return GRID.filter((p) => inside(p) || sides.some((l) => distance(p, l) < 0.6))
}

function randomFrom(seed) {
  return () => {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function choreograph({ stars, bytes }, random) {
  const jitter = (n) => (random() + random() - 1) * n
  const groups = shareOut(bytes)

  const dots = nameCells().map((name) => ({ name, order: name[0] + jitter(9) })).sort((a, b) => a.order - b.order)
  if (dots.length !== DOTS) throw new Error(`The name takes ${dots.length} dots, not ${DOTS}`)
  let next = 0
  groups.forEach((g, i) => dots.slice(next, (next += g.dots)).forEach((d) => { d.group = i }))
  for (const d of dots) {
    d.wave = Math.max(0, Math.min(WAVES - 1, Math.floor(((d.name[0] - 6 + jitter(14)) / 126) * WAVES)))
    d.luck = [random(), random(), random()]
  }

  const widths = groups.map((g) => Math.max(13, Math.ceil(g.dots / 30)))
  const gap = (W - widths.reduce((n, w) => n + w, 0)) / groups.length
  let edge = gap / 2
  groups.forEach((g, i) => {
    const wide = widths[i]
    const left = Math.round(edge)
    edge += wide + gap
    g.middle = left + (wide - 1) / 2
    g.top = FLOOR + 1 - Math.ceil(g.dots / wide)
    const queue = dots.filter((d) => d.group === i).sort((a, b) => a.wave - b.wave)
    for (let row = 0; queue.length; row++) {
      const layer = queue.splice(0, wide)
      const free = layer.map((_, k) => left + k)
      for (const d of layer) d.chart = [free.splice(Math.floor(random() * free.length), 1)[0], FLOOR - row]
    }
  })

  const count = String(stars)
  const left = Math.round((W - 30 - count.length * 21) / 2)
  const heart = [left + 14, 24]
  const star = starCells(...heart, 15.4)
  const strokes = [...count].flatMap((c, i) => place(DIGITS[c], left + 34 + i * 21, 9))
  const sky = []
  for (let tries = 0; sky.length < Math.min(stars, 150) && tries < 60000; tries++) {
    const p = [Math.floor(random() * W), Math.floor(random() * H)]
    const far = (cells, gap) => cells.every(([x, y]) => Math.hypot(x - p[0], y - p[1]) >= gap)
    if (far(star, 3) && strokes.every((l) => distance(p, l) > 7.5) && far(sky, Math.max(2, 5 - tries / 6000))) sky.push(p)
  }
  let digits = []
  for (let reach = 2.3; reach > 0.5; reach -= 0.1) {
    digits = near(strokes, reach)
    if (digits.length <= DOTS - star.length - sky.length) break
  }

  const pool = [...dots]
  const take = (n, score) => pool.sort((a, b) => score(b) - score(a) || a.order - b.order).splice(0, n)
  take(sky.length, (d) => (groups[d.group].rest ? 1 : 0)).forEach((d, i) => { d.star = sky[i]; d.glow = 1 + (i % 3) })
  const gold = take(star.length, (d) => [0, 2, 1][d.group] ?? 0)
  star.sort((a, b) => a[0] + a[1] * 0.6 - b[0] - b[1] * 0.6).forEach((p, i) => { gold[i].star = p })
  const warmth = [0, 5, 4, 3, 2, 1]
  pool.sort((a, b) => warmth[a.group] - warmth[b.group] || a.order - b.order)
  const spread = digits.map((p) => ({ p, at: p[0] + jitter(9) })).sort((a, b) => a.at - b.at)
  pool.forEach((d, i) => { d.star = spread[Math.floor((i * spread.length) / pool.length)].p })

  return { dots, groups, heart }
}

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
const mix = (a, b, t) => a + (b - a) * t
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const rebound = (v, max) => clamp(v < 0 ? -v : v > max ? 2 * max - v : v, 0, max)
const arch = (t) => Math.sin(Math.PI * clamp(t))

function pour({ name: [x0, y0], chart: [x1, y1], luck }, t) {
  const peak = Math.max(1, Math.min(y0, y1) - 2 - luck[0] * 6)
  const y = t < 0.3 ? mix(y0, peak, 1 - (1 - t / 0.3) ** 2) : t < 0.8 ? mix(peak, y1, ((t - 0.3) / 0.5) ** 2) : y1 - arch((t - 0.8) / 0.2) * 0.9
  return [mix(x0, x1, smooth(t / 0.8)), y]
}

function lift({ chart: [x0, y0], star: [x1, y1], luck }, t) {
  const go = smooth((t - 0.1) / 0.9)
  const swing = arch(t) * (4 + luck[0] * 5)
  const span = Math.hypot(x1 - x0, y1 - y0) || 1
  return [
    rebound(mix(x0, x1, go) + ((y1 - y0) / span) * swing + arch(t) * (luck[1] - 0.5) * 7, W - 1),
    rebound(mix(y0, y1, go) - (Math.abs(x1 - x0) / span) * swing + arch(t / 0.2) * 0.7 + arch(t) * (luck[2] - 0.5) * 7, H - 1),
  ]
}

function burst({ star: [x0, y0], name: [x1, y1], luck }, t, [hx, hy]) {
  const [dx, dy] = [x0 - hx, y0 - hy]
  const angle = Math.atan2(dy, dx) + (luck[1] - 0.5) * 0.9
  const push = (6 + luck[0] ** 0.7 * 36) * Math.exp(-Math.hypot(dx, dy) / 90)
  const breath = t < 0.1 ? -0.7 * t : 0
  const blown = 1 - (1 - clamp((t - 0.1) / 0.5)) ** 3
  const x = rebound(x0 + dx * breath + Math.cos(angle) * push * blown, W - 1)
  const y = rebound(y0 + dy * breath + Math.sin(angle) * push * blown * 0.42, H - 1)
  const home = smooth((t - 0.35) / 0.65)
  return [mix(x, x1, home), mix(y, y1, home)]
}

const num = (v) => String(+v.toFixed(2)).replace(/^(-?)0\./, '$1.')
const at = (seconds) => `clock.begin+${num(seconds)}s`

function path(points) {
  let [px, py] = [0, 0]
  return points.map(([x, y]) => {
    const [dx, dy] = [Math.round(x * 10) - px, Math.round(y * 10) - py]
    px += dx
    py += dy
    const [a, b] = [num(dx / 10), num(dy / 10)]
    return `m${a}${b[0] === '-' ? '' : ' '}${b}h0`
  }).join('')
}

const animate = (attribute, begin, seconds, values, more = '') =>
  `<animate attributeName="${attribute}" begin="${begin}" dur="${num(seconds)}" values="${values.join(';')}"${more}/>`
const HOLD = ' fill="freeze"'

function render({ dots, groups, heart }, theme) {
  const ink = (g) => (g.rest ? theme.rest : theme.inks[groups.indexOf(g)])
  const packs = new Map()
  for (const d of dots) {
    const key = [d.group, d.wave, d.glow ?? 0].join()
    packs.set(key, [...(packs.get(key) ?? []), d])
  }

  const show = [...packs].map(([key, pack]) => {
    const [group, wave, glow] = key.split(',').map(Number)
    const late = wave / (WAVES - 1)
    const colour = ink(groups[group])
    const night = glow ? [SIZE, 0.36, 0.52, 0.74][glow] : SIZE
    const move = (step, begin, seconds, [from, to]) =>
      animate('d', at(begin), seconds, Array.from({ length: FRAMES + 1 }, (_, i) => path(pack.map((d) => step(d, i / FRAMES, heart)))), HOLD) +
      animate('stroke-width', at(begin), seconds, [from, 0.62, 0.62, to].map(num), HOLD)
    const ripple = (begin) => animate('stroke-width', at(begin), 0.9, [SIZE, 0.5, 0.98, SIZE].map(num))
    const on = late * 0.9
    return `<path stroke="${colour}" d="${path(pack.map((d) => d.name))}">` +
      animate('stroke-width', 0, on + 0.5, [0, 0, 1.1, SIZE].map(num), ` keyTimes="0;${num(on / (on + 0.5))};${num((on + 0.25) / (on + 0.5))};1"`) +
      animate('stroke', 0, on + 0.7, [theme.text, theme.text, colour], ` keyTimes="0;${num((on + 0.2) / (on + 0.7))};1"`) +
      ripple(1.7 + late * 1.3) +
      move(pour, 4.4 + late * 1.2, 1.3, [SIZE, SIZE]) +
      ripple(7.6 + late * 1.2) +
      move(lift, 10.3 + (1 - late) * 0.7, 1.4, [SIZE, night]) +
      (glow ? animate('stroke-width', at(12.6 + ((wave * 7 + glow * 3) % 10) / 6), 0.8, [night, 0.95, night].map(num)) : '') +
      move(burst, 15.1 + (wave % 4) * 0.05, 1.8, [night, SIZE]) +
      '</path>'
  }).join('\n')

  const label = (g, y) =>
    `<text x="${num(g.middle)}" y="${num(y[0])}" fill="${ink(g)}">${g.share}</text>` +
    `<text x="${num(g.middle)}" y="${num(y[1])}"${g.name.length > 11 ? ` font-size="${num(38 / g.name.length)}"` : ''}>${g.name}</text>`
  const labels = groups.map((g, i) =>
    `<g opacity="0">${label(g, [g.top - 2.4, FLOOR + 5.6])}` +
    animate('opacity', at(6.1 + i * 0.13), 0.35, [0, 1], HOLD) +
    animate('opacity', at(9.9), 0.3, [1, 0], HOLD) + '</g>').join('')

  const still = groups.map((g, i) => `<path stroke="${ink(g)}" d="${path(dots.filter((d) => d.group === i).map((d) => d.name))}"/>`).join('') +
    groups.map((g) => label(g, [FLOOR + 8.4, FLOOR + 4.6])).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.5 -.5 ${W} ${H}">
<style>
path{fill:none;stroke-linecap:round}
text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;font-weight:600;text-anchor:middle}
.still{display:none}
@media (prefers-reduced-motion:reduce){.show{display:none}.still{display:inline}}
</style>
<pattern id="dot" x="-.5" y="-.5" width="1" height="1" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".15" fill="${theme.grid}"/></pattern>
${[1, 0.86, 0.72, 0.58].map((r) => `<ellipse cx="${num(W / 2 - 0.5)}" cy="${num(H / 2 - 0.5)}" rx="${num((W / 2) * r)}" ry="${num((H / 2) * r)}" fill="url(#dot)" opacity=".035"/>`).join('')}
<rect width="0" height="0"><set id="clock" attributeName="x" to="0" begin="0;clock.end" dur="${LOOP}s"/></rect>
<g class="show" stroke-width="${num(SIZE)}" font-size="3.7" fill="${theme.text}">
${show}
${labels}
</g>
<g class="still" stroke-width="${num(SIZE)}" font-size="3.2" fill="${theme.text}">${still}</g>
</svg>
`
}

const today = new Date()
const seed = Number(process.env.SEED ?? today.getUTCFullYear() * 12 + today.getUTCMonth())
const profile = await fetchProfile()
const scene = choreograph(profile, randomFrom(seed))
for (const [name, theme] of Object.entries(THEMES)) await writeFile(new URL(`dots-${name}.svg`, import.meta.url), render(scene, theme))

const alt = `${LOGIN} in 1,000 dots, coloured by language: ${scene.groups.map((g) => `${g.name} ${g.share}`).join(', ')}. ${profile.stars} stars.`
const readme = new URL('README.md', import.meta.url)
await writeFile(readme, (await readFile(readme, 'utf8')).replace(/alt="[^"]*"/, `alt="${alt}"`))
console.log(alt)
