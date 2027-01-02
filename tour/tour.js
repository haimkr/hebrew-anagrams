// A live tour: the site shows by itself how something is done. It says a sentence, points, and presses its own buttons.
// Copied from the software-demo skill. One file, no dependencies, works under a strict Content-Security-Policy, for sites that change pages without loading again.
// The same steps are a tour for visitors, a test (quick: true) and the source of a video.
//
// A step: { id, say?: { en, he }, chapter?, press? | point? | write?, now?, then?, opens?, shows?, check? }
//   point     shows it without a press: a yellow frame around it until the next step (also around `then`)
//   say       may be left out: the step is done at once, without a voice, and the text before it stays. For a small thing between two sentences
//   mark      false: only the hand goes there, without the frame. For a place that isn't what the sentence is about
//   press, point, then, shows   a target: a CSS selector, or { text } = the words on a button, a link or a label: a key for options.words, or { en, he }
//   write     { in: target, text }: fills in a field
//   now       press while the sentence is said, and not when it ends
//   then      a target to point at after the press
//   opens     the end of the address after the press, such as "#new". The page must also be drawn again
//   shows     a target that must be there after the press
//   days      the site's clock goes on by so many days before this step, until the tour ends: "two days later"
//   check     the name of a function in options.checks that must give true
//   live      false: only in the test and the video, and not for visitors. The steps after it must work without it

const wait = ms => new Promise(done => setTimeout(done, ms));
const painted = () => Promise.race([new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))), wait(3000)]);
const isSeen = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';

// The text and the buttons of a tour. In a demonstration (openDemo) they are below the site, and else over it.
const BAR = `
.bar{box-sizing:border-box;padding:4px 14px;background:#14242b;color:#fff;font:17px/1.35 system-ui,sans-serif}
.line,.keys{display:flex;align-items:center}
.line p{flex:1;margin:0;min-height:2.7em;display:flex;align-items:center}
.keys{justify-content:center;gap:14px}
.bar button{min-width:48px;height:44px;padding:0;display:flex;align-items:center;justify-content:center;background:none;color:#fff;border:0;border-radius:10px;font:inherit;cursor:pointer}
.bar button:disabled{opacity:.35}
.bar button:focus-visible{outline:2px solid #fff}
.bar svg{width:26px;height:26px;fill:currentColor}
.bar[dir=rtl] .turns{transform:scaleX(-1)}
.bar .show{display:none}
.bar.is-quiet .line{display:none}
.bar.is-quiet .show{display:flex}
@media (max-height:480px){.bar{display:flex;align-items:center}.line{flex:1}}`;

const STYLE = `${BAR}
:host{all:initial;position:fixed;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
.bar,.panel{pointer-events:auto}
.hand{position:fixed;left:-14px;top:-14px;width:28px;height:28px;border-radius:50%;background:#0004;border:2px solid #fff;box-shadow:0 1px 5px #0008;box-sizing:border-box;z-index:2147483647;pointer-events:none;transition:transform .6s ease-in-out}
.hand.is-down{animation:down .5s}
@keyframes down{45%{box-shadow:0 0 0 14px #ff950088}}
.mark{position:fixed;left:0;top:0;box-sizing:border-box;border-radius:14px;background:#ffd6001c;box-shadow:0 0 0 4px #ffc800,0 0 0 5px #0007,0 0 18px 6px #ffc80099;pointer-events:none}
.mark.is-large{background:none}
.mark[hidden]{display:none}
.bar{position:fixed;inset:auto 12px calc(12px + var(--room,0px));z-index:2147483647;max-width:640px;margin:auto;border-radius:14px}
.bar.is-up{inset:12px 12px auto}
.panel{position:fixed;inset:auto 12px calc(12px + var(--room,0px));max-width:520px;max-height:70vh;overflow:auto;margin:auto;padding:18px;border-radius:16px;background:#14242b;color:#fff;font:18px/1.4 system-ui,sans-serif;box-shadow:0 6px 30px #0008;box-sizing:border-box}
.panel h2{margin:0 0 10px;font-size:20px}.panel h3{margin:14px 0 4px;font-size:16px;opacity:.85}
.panel button{display:block;width:100%;min-height:48px;margin:6px 0;padding:8px 14px;border-radius:10px;border:1px solid #fff6;background:none;color:#fff;font:inherit;text-align:start;cursor:pointer}
.panel button.is-main{background:#fff;color:#14242b;border-color:#fff}
.panel button:focus-visible{outline:3px solid #8fd3e6}
@media (prefers-reduced-motion:reduce){.hand{transition:none}}`;

const ICONS = { back: 'M18 5v14L8 12zM5 5h2v14H5z', next: 'M6 5v14l10-7zM17 5h2v14h-2z', pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', play: 'M8 5v14l11-7z', hide: 'M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z', show: 'M3 5h18v11H9l-4 4v-4H3zM7 8v1.8h10V8zM7 11.4v1.8h7v-1.8z' };
const LABELS = {
    en: { back: 'Back one step', next: 'Forward one step', pause: 'Pause', play: 'Go on', hide: 'Hide the text', show: 'Show the text' },
    he: { back: 'צעד אחורה', next: 'צעד קדימה', pause: 'השהיה', play: 'להמשיך', hide: 'להסתיר את הכיתוב', show: 'להציג את הכיתוב' },
};
/** What can't be taken back but by beginning again. */
const changes = step => !!(step.press || step.write || step.days);

let isGuarded = false;
/** In a demonstration only the tour presses. A press, a key or a scroll of the visitor's own does nothing in the site, and the page around it says that this is a demonstration. */
function guard() {
    if (isGuarded) return;
    isGuarded = true;
    const shield = document.createElement('div'); // over the site, so that nothing in it even looks pressed. What the tour shows later is above it
    shield.popover = 'manual'; shield.dataset.tour = '';
    shield.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;touch-action:none';
    document.body.append(shield); shield.showPopover();
    const stop = e => {
        if (!e.isTrusted || (e.target !== shield && e.target instanceof Element && e.target.closest('[data-tour]'))) return;
        if (e.type === 'keydown' && (e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey)) return; // the keys of the browser itself
        if (e.cancelable) e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === 'pointerdown' || (e.type === 'keydown' && !e.repeat)) parent.postMessage({ demo: e.key === 'Escape' ? 'close' : 'pressed' }, location.origin);
    };
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'click', 'dblclick', 'contextmenu', 'wheel', 'keydown', 'keyup']) addEventListener(type, stop, { capture: true, passive: false });
    // Nobody types here, so a field that the tour or the site goes to must not open the keyboard of a phone over the demonstration.
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (...all) { if (this.matches('input,textarea,[contenteditable]')) this.inputMode = 'none'; return focus.apply(this, all); };
}
const HOME = location.href; // where the site opened, before a tour went to its other pages

let stopLast = null;

/**
 * Plays the steps and gives the problems it met, an empty list when all is well.
 * language (of the voice and its text), around (of the buttons and the list, when the site is in another language), files (the folder of the recordings: <files><id>.mp3), words(key) (the site's text for a key), checks, root (the part that is drawn again, "main"),
 * room (pixels to keep free at the bottom, for a menu), before() (for example: go to the page where the tour begins),
 * from: the steps before this one are done at once and without sound, isPaused: begins in a pause,
 * again(number, isPaused): opens the site afresh and plays from that step. Going back needs it, because what was pressed can't be unpressed. list() gives it.
 * patience: milliseconds to wait for what a step needs or opens. More for a site that loads a big file on a slow phone.
 * live: leaves out the steps with live: false. By itself for visitors; with quick, it tests what they get.
 * quick (no sound and no pauses: the test), bare (no text and no buttons: for a video, which has captions of its own).
 */
export async function play(steps, { language = 'en', around = language, files = '', words = key => key, checks = {}, root = 'main', room = 0, before, again, from = 0, isPaused = false, quick = false, bare = false, live = !quick && !bare, patience = 3000 } = {}) {
    stopLast?.();
    if (live) steps = steps.filter(step => step.live !== false);
    const dock = quick || bare ? null : window.frameElement?.tourDock ?? null; // below the site, in the page that opened the demonstration
    const audio = dock?.audio ?? new Audio();
    if (files && !quick && steps[from] && said(steps[from], language)) { audio.src = new URL(files + steps[from].id + '.mp3', document.baseURI).href; audio.load(); } // still inside the press: later, an iPhone may refuse the sound
    // A tour presses real buttons, so it runs only where nothing can be kept or sent: in demo mode (demo-mode.js).
    if (!globalThis.demoMode) throw new Error('A tour runs only in demo mode: open the page with ?demo');
    const RealDate = globalThis.Date;
    let days = 0;
    const goOn = more => {
        days += more;
        const now = () => RealDate.now() + days * 864e5;
        globalThis.Date = class extends RealDate { constructor(...all) { if (all.length) super(...all); else super(now()); } static now() { return now(); } };
    };
    await before?.();
    const tell = detail => dispatchEvent(new CustomEvent('tour', { detail }));
    const problems = [], host = document.createElement('div'), shadow = host.attachShadow({ mode: 'open' }), style = new CSSStyleSheet();
    style.replaceSync(STYLE);
    shadow.adoptedStyleSheets = [style];

    let isOn = true, isAgain = false, ended, at = 0, goal = null, hasActed = false, leave = () => {}, left, resume = () => {}, resumed, voice = null;
    const finished = new Promise(done => { ended = done; });
    const isHere = () => isOn && goal === null;
    const isFast = () => quick || at < from;
    const sleep = ms => Promise.race([finished, left, wait(ms)]);
    const gate = () => isPaused ? Promise.race([finished, left, resumed]) : null;

    const labels = LABELS[around] ?? LABELS.en, doc = dock?.place.ownerDocument ?? document;
    const make = (tag, name = '', ...inside) => { const e = doc.createElement(tag); e.className = name; e.append(...inside); return e; };
    const draw = (button, name) => {
        const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', ICONS[name]); path.setAttribute('fill-rule', 'evenodd'); svg.append(path);
        button.replaceChildren(svg); button.setAttribute('aria-label', labels[name]); button.title = labels[name];
    };
    const key = (name, press, css = '') => { const e = make('button', css); e.type = 'button'; e.onclick = press; draw(e, name); return e; };

    const pause = on => {
        isPaused = on;
        draw(hold, on ? 'play' : 'pause');
        if (on) { resumed = new Promise(done => { resume = done; }); audio.pause(); } else { resume(); voice?.(); }
    };
    const stepBack = () => { let i = at - 1; while (i > 0 && !said(steps[i], language)) i--; return i; }; // a step without words belongs to the one before it
    const undoes = () => steps.slice(stepBack(), hasActed ? at + 1 : at).some(changes);
    const quiet = on => { if (dock) dock.isQuiet = on; bar.classList.toggle('is-quiet', on); (on ? show : hold).focus({ preventScroll: true }); };
    const text = make('p'), back = key('back', () => {
        if (at === 0 || isFast()) return;
        if (undoes()) { isAgain = true; stop(); dock?.busy(true); again(stepBack(), isPaused); } else { goal = stepBack(); leave(); }
    }, 'turns'), hold = key('pause', () => pause(!isPaused)), next = key('next', () => { if (!isFast()) leave(); }, 'turns'), show = key('show', () => quiet(false), 'show');
    const bar = make('div', 'bar', make('div', 'line', text, key('hide', () => quiet(true))), make('div', 'keys', back, hold, next, show));
    const buttons = () => { back.disabled = at === 0 || isFast() || (!again && undoes()); next.disabled = isFast(); };
    text.setAttribute('role', 'status');
    bar.dir = ['he', 'ar'].includes(language) ? 'rtl' : 'ltr'; bar.style.setProperty('--room', room + 'px'); bar.classList.toggle('is-quiet', !!dock?.isQuiet);
    if (isPaused) pause(true);

    const hand = document.createElement('i');
    hand.className = 'hand'; hand.style.transform = `translate(${innerWidth / 2}px,${innerHeight * 0.7}px)`;
    // The yellow frame around what is shown and not pressed. It follows its target when the page scrolls or is drawn again.
    const mark = document.createElement('div');
    let marked = null;
    mark.className = 'mark'; mark.hidden = true;
    const follow = () => {
        if (!isOn || !marked) { mark.hidden = true; return; }
        if (!marked.e.isConnected) marked.e = target(marked.what) ?? marked.e;
        const r = marked.e.getBoundingClientRect();
        mark.hidden = r.width === 0; mark.classList.toggle('is-large', r.height > 120); // no colour over a picture
        mark.style.transform = `translate(${r.left - 5}px,${r.top - 5}px)`; mark.style.width = `${r.width + 10}px`; mark.style.height = `${r.height + 10}px`;
        requestAnimationFrame(follow);
    };
    const frame = (e, what) => { const isNew = !marked; marked = { e, what }; if (isNew) follow(); };
    shadow.append(mark, hand); host.popover = 'manual'; host.dataset.tour = ''; document.body.append(host);
    if (dock) dock.place.replaceChildren(bar); else if (!bare) shadow.append(bar);
    // Above a dialog that the site opened. The button that is in use stays so.
    const lift = () => { const used = shadow.activeElement; if (host.matches(':popover-open')) host.hidePopover(); host.showPopover(); used?.focus({ preventScroll: true }); };
    lift();

    const stop = () => {
        if (!isOn) return;
        isOn = false; audio.pause(); host.remove(); globalThis.Date = RealDate; stopLast = null; ended();
        if (dock && !isAgain) { dock.place.replaceChildren(); dock.busy(false); }
    };
    stopLast = stop;

    const target = what => {
        if (typeof what === 'string') return [...document.querySelectorAll(what)].find(isSeen);
        const wanted = typeof what.text === 'object' && !Array.isArray(what.text) ? what.text[language] : words(...[what.text].flat()), all = [...document.querySelectorAll('button,a,label,summary,[role=button]')].filter(isSeen);
        return all.find(e => e.textContent.trim() === wanted) ?? all.find(e => e.textContent.includes(wanted));
    };
    const until = async test => { for (let i = 0; i < patience / 50 && isHere(); i++) { const r = await test(); if (r) return r; await wait(50); } return null; };
    const find = async what => { const e = await until(() => target(what)); if (!e && isHere()) throw new Error(`${JSON.stringify(what)} isn't there`); return e; };

    const speak = async step => {
        const line = said(step, language), mine = left;
        if (isFast() || !line) return;
        await painted(); // never about a screen that isn't there yet
        if (!isOn || left !== mine) return;
        const talk = new Promise(done => {
            let isTold = false, isSilent = false;
            const isMine = () => isOn && left === mine;
            const heard = () => { if (!isTold) { isTold = true; tell({ type: 'say', id: step.id }); } };
            const silent = async () => { // no recording or no sound: time to read
                if (isSilent) return;
                isSilent = true; voice = null; heard();
                if (files) tell({ type: 'silent', id: step.id });
                for (let rest = 700 + line.length * 70; rest > 0 && isMine(); await wait(100)) if (!isPaused) rest -= 100;
                done();
            };
            if (!files) return silent();
            audio.onplaying = heard; audio.onended = done; audio.onerror = () => { if (isMine()) silent(); };
            const file = new URL(files + step.id + '.mp3', document.baseURI).href;
            if (audio.src !== file) audio.src = file; else if (audio.currentTime > 0) audio.currentTime = 0;
            // A pause or another step breaks off a sound that is about to begin (AbortError): that isn't a sound that can't be heard.
            voice = () => { audio.play().catch(e => { if (isMine() && e.name !== 'AbortError') silent(); }); };
            if (!isPaused) voice();
        });
        return Promise.race([finished, left, talk]);
    };
    const goTo = async e => {
        lift();
        let r = e.getBoundingClientRect();
        const [from, to] = isFast() ? [] : inSight(e, r, dock || bare ? 0 : room + 100);
        if (!isFast() && (r.top < from || r.bottom > to)) { // the visitor can't scroll, so all of it has to be in sight, or its beginning when it is too high for that
            const kept = e.style.scrollMargin;
            e.style.scrollMargin = `${from}px 0 ${innerHeight - to}px`;
            e.scrollIntoView({ block: r.height < to - from ? 'center' : 'start', behavior: 'smooth' });
            e.style.scrollMargin = kept;
            for (let i = 0, last = null; i < 15 && isHere(); i++) { await sleep(120); const now = e.getBoundingClientRect().top; if (now === last && i > 2) break; last = now; } // until the scrolling ended
            r = e.getBoundingClientRect();
        }
        if (!dock && !bare) { // the text moves to the top when it would cover the thing it speaks about
            bar.classList.remove('is-up');
            const b = bar.getBoundingClientRect();
            bar.classList.toggle('is-up', r.height < innerHeight / 2 && r.bottom > b.top - 8 && r.top < b.bottom + 8);
        }
        hand.style.transform = `translate(${r.left + r.width / 2}px,${r.top + Math.min(r.height / 2, innerHeight / 3)}px)`;
        tell({ type: 'look', box: { x: r.x, y: r.y, width: r.width, height: r.height } });
        if (!isFast()) await sleep(700);
    };

    const run = async step => {
        if (step.days) goOn(step.days);
        text.textContent = said(step, language) || text.textContent;
        marked = null; mark.hidden = true;
        const spoken = speak(step), what = step.press ?? step.write?.in ?? step.point;
        if (what) {
            const e = await find(what);
            if (!isHere()) return;
            await goTo(e);
            if (step.point && step.mark !== false && !step.press && !step.write && isHere()) frame(e, what);
            const since = performance.now();
            if (!step.now) await spoken;
            if (!isFast() && marked) await sleep(Math.max(0, 2200 - (performance.now() - since))); // time to see it, also when the sentence is short
            if (!isFast() && said(step, language)) await gate();
            if (!isHere()) return;
            if (step.press || step.write) {
                const page = document.querySelector(root), old = page?.innerHTML;
                hand.classList.remove('is-down'); void hand.offsetWidth; hand.classList.add('is-down');
                tell({ type: 'press', id: step.id });
                if (!isFast()) { await sleep(250); if (!isHere()) return; } // the ring is seen on the button, and not on the screen that takes its place
                hasActed = true; buttons();
                if (step.write) fill(e, step.write.text[language] ?? step.write.text); else e.click();
                if (step.opens && !(await until(() => (location.pathname + location.search + location.hash).endsWith(step.opens) && (document.querySelector(root) !== page || page?.innerHTML !== old))) && isHere()) throw new Error(`${step.opens} didn't open`);
            }
            if (step.shows) await find(step.shows);
            if (step.check && !(await until(checks[step.check] ?? (() => { throw new Error(`there is no check "${step.check}"`); }))) && isHere()) throw new Error(`the check "${step.check}" failed`);
            if (step.then) { const next = await find(step.then); if (isHere()) { await goTo(next); if (isHere()) frame(next, step.then); } }
        }
        await spoken;
        if (!isFast()) { if (said(step, language)) await gate(); await sleep(350); }
    };
    while (at < steps.length && isOn) {
        const step = steps[at];
        goal = null; voice = null; hasActed = !!step.days; left = new Promise(done => { leave = done; });
        if (at === from) dock?.busy(false);
        buttons();
        tell({ type: 'step', id: step.id });
        try { await run(step); } catch (e) { problems.push(`${step.id}: ${e.message}`); tell({ type: 'problem', id: step.id }); break; }
        if (!isOn) break;
        audio.pause();
        at = goal ?? at + 1;
    }
    if (isAgain) await new Promise(() => {}); // the page is about to open afresh
    const isWhole = isOn;
    stop();
    tell({ type: 'end', isWhole });
    return problems;
}

/**
 * For the site's own page: opens the site again in demo mode, over the page, and closes it without a trace. The visitor's page and data stay as they are.
 * There, the site calls list() by itself. address: the site with ?demo in it.
 * The site is seen only when it says that it is in demo mode. If it doesn't, because something blocked it, a short message and a way back to the site take its place.
 * failText, backLabel: its words, in the language of the page when it is Hebrew or English. onFail: for a site that says it in its own way, instead of the message.
 * The page around it is a frame in a colour of its own, with the word badge, the title of the guide and label. A press in the site does nothing (guard) and shows pressed for a moment.
 * report: the address of the small page that counts failures (tour-failed.html), or nothing. What is sent: which guide, which step, and what failed:
 *   no-start (it didn't open), step (a step didn't work, so it stopped), back (it didn't open again after a step back), no-sound (it went on, with the text alone).
 */
export function openDemo(address, { label = 'The site presses by itself. Nothing is saved.', badge = 'Demo', title = '', pressed = 'A demo: taps do nothing. Close it to use the site.', closeLabel = 'Close', failText, backLabel, onFail, report, patience = 10000 } = {}) {
    const isHebrew = document.documentElement.lang === 'he', said = new Set();
    const host = document.createElement('div'), shadow = host.attachShadow({ mode: 'open' }), style = new CSSStyleSheet();
    style.replaceSync(`${BAR}
dialog{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;background:#5b2a86;color:#fff;font:16px/1.3 system-ui,sans-serif}
dialog{overflow:hidden;overflow:clip}.top,.place{touch-action:none}dialog[open]{display:flex;flex-direction:column}.top{display:flex;align-items:center;gap:12px;padding:6px 14px;min-height:52px;box-sizing:border-box}.top p{flex:1;min-width:0;margin:0}.name{display:block;font-weight:700;font-size:17px}.badge{display:inline-block;margin-inline-end:8px;padding:1px 9px;border-radius:99px;background:#fff;color:#5b2a86;font-size:15px}.what{display:block;font-size:14px;min-height:2.6em}.top.is-pressed{animation:pressed .5s 2}@keyframes pressed{50%{background:#a04fd8}}.is-pressed .what{font-weight:700}@media (prefers-reduced-motion:reduce){.top.is-pressed{animation:none;background:#7d3bb0}}
@media (min-width:600px){.what{min-height:0}}iframe{flex:1;min-height:0;width:calc(100% - 12px);margin:0 6px;border:0;border-radius:8px;background:#fff}iframe.is-busy{opacity:.15;pointer-events:none}
.top button{flex:none;min-width:48px;min-height:44px;padding:0 14px;border:1px solid #fffa;border-radius:10px;background:none;color:#fff;font:inherit;cursor:pointer}.place{margin-top:6px}.top button:focus-visible{outline:2px solid #fff}.place .bar{padding-bottom:max(4px,env(safe-area-inset-bottom))}
.failed{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;text-align:center;font-size:19px}.failed p{margin:0;max-width:26em}.failed button{min-height:52px;padding:8px 26px;border:0;border-radius:12px;background:#fff;color:#14242b;font:inherit;cursor:pointer}.failed button:focus-visible{outline:3px solid #8fd3e6}`);
    shadow.adoptedStyleSheets = [style];
    const box = document.createElement('dialog'), top = document.createElement('div'), place = document.createElement('div'), text = document.createElement('p'), name = document.createElement('span'), tag = document.createElement('span'), titled = document.createElement('bdi'), what = document.createElement('span'), end = document.createElement('button'), frame = document.createElement('iframe');
    top.className = 'top'; place.className = 'place'; name.className = 'name'; tag.className = 'badge'; what.className = 'what'; tag.textContent = badge; titled.textContent = title; what.textContent = label; what.setAttribute('role', 'status'); name.append(tag, titled); text.append(name, what); end.type = 'button'; end.textContent = `✕ ${closeLabel}`; end.setAttribute('aria-label', closeLabel); frame.title = `${badge}. ${label}`; frame.allow = 'autoplay'; frame.name = 'demo-mode'; frame.style.visibility = 'hidden'; frame.src = address;
    box.dir = getComputedStyle(document.documentElement).direction;
    let isOpen = false, last = ['none', 'none'];
    const tellUs = (tour, step, what) => { if (report && !said.has(what)) { said.add(what); countFailure(report, [tour, step, what]); } };
    let calm = 0;
    const wasPressed = () => { clearTimeout(calm); what.textContent = pressed; top.classList.add('is-pressed'); calm = setTimeout(() => { what.textContent = label; top.classList.remove('is-pressed'); }, 5000); };
    const hear = e => {
        if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
        if (e.data?.demo === 'close') box.close();
        if (e.data?.demo === 'ready') { clearTimeout(late); isOpen = true; frame.style.visibility = ''; }
        if (e.data?.demo === 'title') titled.textContent = e.data.title;
        if (e.data?.demo === 'pressed') wasPressed();
        if (e.data?.demo === 'at') last = [e.data.tour, e.data.step];
        if (e.data?.demo === 'failed') tellUs(e.data.tour, e.data.step, e.data.what);
    };
    const fail = () => {
        tellUs(...last, isOpen ? 'back' : 'no-start');
        if (onFail) { box.close(); onFail(); return; }
        const message = document.createElement('div'), words = document.createElement('p'), back = document.createElement('button');
        message.className = 'failed'; words.setAttribute('role', 'alert'); back.type = 'button'; back.onclick = () => box.close();
        words.textContent = failText ?? (isHebrew ? 'ההדרכה לא נפתחה הפעם. האתר עצמו עובד כרגיל.' : "The guide didn't open this time. The site itself works as usual.");
        back.textContent = backLabel ?? (isHebrew ? 'חזרה לאתר' : 'Back to the site');
        clearTimeout(calm); frame.tourDock.audio.pause(); message.append(words, back); frame.remove(); place.remove(); text.textContent = ''; box.append(message); back.focus();
    };
    const expect = () => setTimeout(fail, patience);
    let late = expect();
    // The tour in the frame puts its text and buttons here, and its sound: they stay when it opens the site afresh to go a step back.
    frame.tourDock = { place, audio: new Audio(), isQuiet: false, busy: isBusy => { frame.classList.toggle('is-busy', isBusy); clearTimeout(late); if (isBusy) late = expect(); } };
    addEventListener('message', hear);
    // All of it stays in what the phone really shows, also with an open keyboard or a page that was enlarged: else the top or the buttons could be out of sight.
    const seen = window.visualViewport, fit = () => {
        const isLarge = seen.scale > 1.01;
        Object.assign(box.style, { top: `${seen.offsetTop}px`, height: `${seen.height}px`, left: isLarge ? `${seen.offsetLeft}px` : '', right: isLarge ? 'auto' : '' /* else it wins over left on a right-to-left page */, width: isLarge ? `${seen.width}px` : '' });
    };
    for (const name of ['resize', 'scroll']) seen?.addEventListener(name, fit);
    box.addEventListener('wheel', e => e.preventDefault(), { passive: false }); // the page behind it stays where it was
    end.onclick = () => box.close();
    box.onclose = () => { clearTimeout(late); clearTimeout(calm); frame.tourDock.audio.pause(); removeEventListener('message', hear); for (const name of ['resize', 'scroll']) seen?.removeEventListener(name, fit); host.remove(); };
    top.append(text, end); box.append(top, frame, place); shadow.append(box); document.body.append(host); box.showModal(); if (seen) fit();
}

/** One more failure in the site's own counter, from a small page in a hidden frame. Nothing waits for it, and when it is blocked nothing happens. Not from a computer that tests the site. */
function countFailure(page, names) {
    try {
        if (!navigator.onLine || /^(localhost|127\.|\[::1\]|.*\.(localhost|test)$)/.test(location.hostname)) return;
        const frame = document.createElement('iframe');
        frame.hidden = true; frame.referrerPolicy = 'no-referrer'; frame.title = '';
        frame.src = `${page}#${names.map(name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'none').join('/')}`;
        document.body.append(frame);
        setTimeout(() => frame.remove(), 30000);
    } catch { /* the site goes on */ }
}

/**
 * The list of the tours (TOURS of tours.js), by sections. After each one: the next, the one before, again, or the list.
 * options: as in play(), and files is the folder of all the recordings (<files><tour id>/<step id>.mp3). before also gets the tour.
 */
export function list(tours, options = {}) {
    const around = options.around ?? options.language ?? 'en', word = v => (typeof v === 'object' ? v[around] ?? Object.values(v)[0] : v), isRight = ['he', 'ar'].includes(around);
    const L = isRight ? { all: 'הדרכות', next: 'הבא', back: 'הקודם', again: 'שוב', done: 'סיום', failed: 'ההדרכה נעצרה באמצע. האתר עצמו עובד כרגיל.', leave: 'חזרה לאתר' } : { all: 'Guides', next: 'Next', back: 'Previous', again: 'Again', done: 'Close', failed: 'The guide stopped in the middle. The site itself works as usual.', leave: 'Back to the site' };
    let isUsed = false;
    const open = (tour, step, isStill) => {
        const address = new URL(HOME);
        address.searchParams.set('at', [tour.id, step, isStill ? 1 : 0, Date.now()].join('.')); address.hash = ''; // the time: an address that is new also when it is the same step
        location.replace(address);
    };
    const start = async (at, from = 0, isPaused = false) => {
        const tour = tours[at];
        if (isUsed) { window.frameElement?.tourDock?.busy(true); open(tour, from, isPaused); return; } // what the tour before it wrote and pressed is still in the site, so the site opens afresh
        isUsed = true;
        parent.postMessage({ demo: 'title', title: word(tour.title) }, location.origin);
        let isWhole = false;
        const hear = ({ detail }) => {
            const tell = more => parent.postMessage({ tour: tour.id, step: detail.id, ...more }, location.origin);
            if (detail.type === 'end') isWhole = detail.isWhole;
            if (detail.type === 'step') tell({ demo: 'at' });
            if (detail.type === 'problem') tell({ demo: 'failed', what: 'step' });
            if (detail.type === 'silent') tell({ demo: 'failed', what: 'no-sound' });
        };
        addEventListener('tour', hear);
        const problems = await play(tour.steps, { ...options, files: options.files ? `${options.files}${tour.id}/` : '', from, isPaused, before: () => options.before?.(tour), again: (step, isStill) => open(tour, step, isStill) });
        removeEventListener('tour', hear);
        show(isWhole && problems.length === 0 ? at : null, problems.length > 0);
    };
    const leave = () => parent.postMessage({ demo: 'close' }, location.origin);
    const show = (at = null, isFailed = false) => {
        const host = document.createElement('div'), shadow = host.attachShadow({ mode: 'open' }), style = new CSSStyleSheet(), panel = document.createElement('div');
        style.replaceSync(STYLE); shadow.adoptedStyleSheets = [style]; host.popover = 'manual'; host.dataset.tour = '';
        if (at === null) parent.postMessage({ demo: 'title', title: '' }, location.origin);
        panel.className = 'panel'; panel.dir = isRight ? 'rtl' : 'ltr'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', L.all); panel.style.setProperty('--room', (options.room ?? 0) + 'px');
        const put = (tag, text, press, name = '') => { const e = document.createElement(tag); e.textContent = text; e.className = name; if (press) { e.type = 'button'; e.onclick = () => { host.remove(); press(); }; } panel.append(e); return e; };
        put('h2', at === null ? L.all : `✓ ${word(tours[at].title)}`);
        if (isFailed) { put('p', L.failed).setAttribute('role', 'alert'); put('button', L.leave, leave, 'is-main'); }
        if (at === null) {
            let section = '';
            tours.forEach((tour, i) => { const name = word(tour.section ?? ''); if (name && name !== section) put('h3', section = name); put('button', `${i + 1}. ${word(tour.title)}`, () => start(i)); });
        } else {
            if (tours[at + 1]) put('button', `${L.next}: ${word(tours[at + 1].title)}`, () => start(at + 1), 'is-main');
            if (tours[at - 1]) put('button', `${L.back}: ${word(tours[at - 1].title)}`, () => start(at - 1));
            put('button', L.again, () => start(at));
            put('button', L.all, () => show());
        }
        if (!isFailed) put('button', L.done, leave);
        panel.onkeydown = e => { if (e.key === 'Escape') leave(); };
        shadow.append(panel); document.body.append(host); host.showPopover(); panel.querySelector('button').focus();
    };
    const [, id, step, isStill] = /^(.+)\.(\d+)\.([01])\.\d+$/.exec(new URLSearchParams(location.search).get('at') ?? '') ?? [], asked = tours.findIndex(tour => tour.id === id);
    guard();
    if (asked >= 0) start(asked, Number(step), isStill === '1'); else show();
    parent.postMessage({ demo: 'ready' }, location.origin);
}

/** From where to where the window shows the page, above and below a target: without the bars that stay in their place and cover it. A target that is in such a bar or in a dialog has all of the window. below: what the text of the tour takes. */
function inSight(e, r, below) {
    const held = e => { while (e && !['fixed', 'sticky'].includes(getComputedStyle(e).position)) e = e.parentElement; return e; };
    let top = 0, bottom = innerHeight - below;
    if (held(e)) return [top, bottom];
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), bar = y => { const b = held(document.elementsFromPoint(x, y).find(e => !e.closest('[data-tour]')))?.getBoundingClientRect(); return b && b.height < innerHeight / 2 ? b : null; };
    for (let i = 0, b; i < 4 && (b = bar(top + 1)) && b.bottom > top; i++) top = b.bottom;
    for (let i = 0, b; i < 4 && (b = bar(bottom - 1)) && b.top < bottom; i++) bottom = b.top;
    return bottom - top > 100 ? [top + 8, bottom - 8] : [0, innerHeight - below];
}

const said = (step, language) => step.say?.[language] ?? (typeof step.say === 'string' ? step.say : '');

// Also for sites that watch their fields, such as React's.
function fill(field, value) {
    field.focus({ preventScroll: true });
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
}
