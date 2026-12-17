// Batch 2 checks + phone-width screenshots: pot of gold, no-tie skins, league switches, scorecard par/index, tee yardage.
// Usage: node scripts/batch2-e2e.mjs [baseUrl]   (default http://localhost:4173/ — run `npx vite preview` first)
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173/';
const OUT = new URL('../screenshots/', import.meta.url).pathname; fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: ['/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p)), args: ['--no-sandbox'] });
const problems = []; let fails = 0;
const ok = (cond, msg, d = '') => { console.log(`  ${cond ? '✓' : '✗'} ${msg} ${d}`); if (!cond) { fails++; problems.push(msg); } };
async function open({ vw = 390, vh = 844 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('carry:prefs', JSON.stringify({ theme: 'dark', onboarded: true, mode: 'local' })); sessionStorage.setItem('init', '1'); } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/404|favicon|Failed to load resource/.test(m.text())) problems.push('console: ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  return p;
}
const shot = async (p, name, opts = {}) => { await p.waitForTimeout(400); await p.screenshot({ path: OUT + 'batch2-' + name + '.png', ...opts }); console.log('    📸 screenshots/batch2-' + name + '.png'); };
const league = async (p) => { await p.waitForTimeout(600); return p.evaluate(() => { const db = JSON.parse(localStorage.getItem('carry:v1') || '{}'); return Object.values(db.leagues || {}).find((l) => l.weeks) || null; }); };
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

console.log('Skins page: pot of gold + no-tie skins');
let p = await open();
await p.goto(BASE + '#/skins'); await p.waitForSelector('[data-testid=pot-of-gold]', { timeout: 15000 });
const potText = await p.locator('[data-testid=pot-of-gold]').innerText();
ok(/Pot of gold/i.test(potText) && /\$\d+/.test(potText), 'pot of gold card with a running total', potText.replace(/\s+/g, ' ').slice(0, 120));
const eyebrow = await p.locator('.page-head .eyebrow').first().innerText();
ok(/Gross skins · no ties/i.test(eyebrow), 'demo plays gross, no-tie skins', eyebrow);
const perSkin = await p.locator('.stat', { hasText: 'Per skin' }).locator('.v').innerText();
ok(/^\$\d+$/.test(perSkin.trim()) || perSkin.trim() === '–', 'per-skin value is whole dollars', perSkin);
ok(!(await overflow(p)), 'no horizontal overflow at 390');
await shot(p, '01-skins-pot-of-gold');
await shot(p, '02-skins-full', { fullPage: true });

console.log('League settings: play without handicaps + pot of gold final week');
await p.goto(BASE + '#/league'); await p.waitForSelector('[data-testid=gold-setting]', { timeout: 15000 });
await p.getByRole('switch', { name: 'Pay out the pot of gold' }).click();
await p.waitForSelector('[data-testid=gold-date]');
let L = await league(p);
const w7 = L.weeks.find((w) => w.number === 7);
await p.fill('[data-testid=gold-date]', w7.date); await p.waitForTimeout(300);
const goldTxt = await p.locator('[data-testid=gold-setting]').innerText();
ok(/Week 7/.test(goldTxt), 'final date picks week 7', goldTxt.replace(/\s+/g, ' ').slice(0, 140));
const hcpSwitch = p.getByRole('switch', { name: 'Play without handicaps' });
await hcpSwitch.scrollIntoViewIfNeeded();
await hcpSwitch.click(); await p.waitForTimeout(300);
L = await league(p);
ok(L.settings.noHandicaps === true && L.settings.skins.potOfGold.on === true && L.settings.skins.potOfGold.date === w7.date, 'settings saved in the league JSON', JSON.stringify({ noHandicaps: L.settings.noHandicaps, potOfGold: L.settings.skins.potOfGold }));
const cards = p.locator('.grid-2').nth(1);
await cards.scrollIntoViewIfNeeded();
await p.evaluate(() => window.scrollBy(0, -70));
await shot(p, '03-league-settings');
await p.locator('[data-testid=skins-rule]').evaluate((el) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -170); });
await shot(p, '03b-league-pot-setting');
await p.goto(BASE + '#/table'); await p.waitForTimeout(700);
ok(/Lowest cumulative gross/.test(await p.evaluate(() => document.body.innerText)), 'standings read gross with handicaps off');
await p.goto(BASE + '#/skins'); await p.waitForSelector('[data-testid=pot-of-gold]');
await p.locator('.chip', { hasText: 'Week 7' }).click(); await p.waitForTimeout(300);
const wk7 = await p.evaluate(() => document.body.innerText);
ok(/Pot of gold week/i.test(wk7) && /\bGold\b/i.test(wk7), 'week 7 shows the pot of gold joining its skins');
await shot(p, '04-skins-gold-week');
// back on, so the rest runs with handicaps
await p.goto(BASE + '#/league'); await p.waitForSelector('[data-testid=gold-setting]');
await p.getByRole('switch', { name: 'Play without handicaps' }).click(); await p.waitForTimeout(300);
L = await league(p);
ok(L.settings.noHandicaps === false, 'handicaps back on');

console.log('Course picker: par + index off the scorecard, back nine, tee yardage');
await p.goto(BASE + '#/courses'); await p.waitForSelector('[data-testid=course-add]');
await p.click('[data-testid=course-add]');
await p.waitForSelector('[data-testid=course-result]', { timeout: 20000 });
await p.fill('[data-testid=course-search]', 'Torrey South'); await p.waitForTimeout(400);
await p.locator('[data-testid=course-result]').first().click();
await p.waitForSelector('[data-testid=course-setup]', { timeout: 10000 });
await p.locator('.seg button', { hasText: 'Back 9' }).click(); await p.waitForTimeout(300);
const back = await p.$$eval('[aria-label^="Par hole"]', (xs) => xs.map((x) => x.value).join(','));
const backIdx = await p.$$eval('[aria-label^="Card index hole"]', (xs) => xs.map((x) => x.value).join(','));
ok(back === '4,3,4,5,4,4,3,4,5', 'back nine pars = card holes 10–18', back);
ok(backIdx === '16,14,2,6,8,12,18,4,10', 'back nine index = card holes 10–18', backIdx);
await p.locator('.seg button', { hasText: 'From the card' }).click().catch(() => {});
await p.waitForSelector('[data-testid=course-tees]', { timeout: 10000 });
const teeOpts = await p.locator('[data-testid=course-tees] .tee-opt').allInnerTexts();
ok(teeOpts.some((t) => /\d,\d{3} yds/.test(t)), 'tee list leads with this nine\'s yardage', teeOpts.map((t) => t.replace(/\s+/g, ' ')).join(' | '));
await p.locator('[aria-label="Par hole 10"]').scrollIntoViewIfNeeded();
await shot(p, '05-picker-back-nine');
await p.locator('[data-testid=course-tees]').scrollIntoViewIfNeeded();
await shot(p, '06-picker-tee-yardage');
await p.click('[data-testid=course-use]');
await p.waitForSelector('[data-testid=tee-boxes]', { timeout: 10000 });
await p.getByRole('button', { name: /^Save/ }).last().click(); await p.waitForTimeout(500);
L = await league(p);
const tp = L.courses.find((c) => /Torrey/.test(c.name));
ok(tp && tp.holes.map((h) => h.par).join(',') === '4,3,4,5,4,4,3,4,5', 'saved course has the card\'s back-nine pars', tp && tp.holes.map((h) => h.par + '/' + h.si).join(' '));
ok(tp && tp.teeSets.some((t) => t.yards > 2000), 'saved tees carry yardage', tp && tp.teeSets.map((t) => t.name + ' ' + t.yards).join(', '));

console.log('Week setup: tee dropdown shows yardage');
await p.goto(BASE + '#/scores/w7'); await p.waitForSelector('[data-testid=skins-toggle]', { timeout: 15000 });
await p.getByRole('button', { name: /Week$/ }).click();
const v = await p.locator('.sheet select').first().locator('option', { hasText: 'Torrey' }).getAttribute('value');
await p.locator('.sheet select').first().selectOption(v);
await p.waitForSelector('[data-testid=weeksheet-tee]');
const sheetOpts = await p.locator('[data-testid=weeksheet-tee] option').allInnerTexts();
ok(sheetOpts.some((t) => /yds/.test(t)), 'week sheet tee options show yardage', sheetOpts.join(' | '));
await p.getByRole('button', { name: 'Save' }).click(); await p.waitForTimeout(400);
await p.waitForSelector('[data-testid=week-tee]');
const opts = await p.locator('[data-testid=week-tee] option').allInnerTexts();
ok(opts.filter((t) => /yds/.test(t)).length >= 3, 'week tee dropdown: yardage first, rating/slope after', opts.join(' | '));
// a native dropdown can't be captured open, so show it as a list box for the screenshot
await p.evaluate(() => { const s = document.querySelector('[data-testid=week-tee]'); s.size = s.options.length; s.style.height = 'auto'; });
await p.locator('[data-testid=week-tee]').scrollIntoViewIfNeeded();
await p.evaluate(() => window.scrollBy(0, -120));
await shot(p, '07-week-tee-dropdown');

console.log(problems.length ? '\nProblems:\n' + problems.map((x) => '  - ' + x).join('\n') : '\nNo console errors.');
await browser.close();
process.exit(fails || problems.length ? 1 : 0);
