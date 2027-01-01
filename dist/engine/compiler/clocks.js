import { CLOCKED_PARAMS, MOVING_PARAMS, stillBecause } from "../attributes.js";
import { isPositional } from "../program.js";
import { SLOTS } from "../style.js";
import { bareSwingLevel, noteValue, stepsPerPulse, swingAt, swingLevelProblem, swungSteps, tapPositions } from "../meter.js";
import { meterUnder } from "../clocking.js";
import { perSecond as rateIn } from "../parser/units.js";
export const HELD_STEP = 600;
export const tapClockName = (meter, tap, bars) => `${meter}:${tap.written}${bars > 1 ? `:${bars}` : ''}`;
export function derivedTap(root, second) {
    const pulses = root.perSecond / stepsPerPulse(root.meter);
    const steps = second.scan ? second.perSecond : second.perSecond / Math.max(1e-12, second.beat);
    const x = steps / pulses;
    if (!(x > 0) || !Number.isFinite(x))
        return null;
    let [n0, d0, n1, d1] = [0, 1, 1, 0];
    let rest = x;
    for (let i = 0; i < 40; i++) {
        const a = Math.floor(rest);
        [n0, d0, n1, d1] = [n1, d1, a * n1 + n0, a * d1 + d0];
        if (d1 > 100_000)
            return null;
        if (Math.abs(n1 / d1 - x) <= 1e-9 * x)
            break;
        if (rest - a < 1e-12)
            break;
        rest = 1 / (rest - a);
    }
    if (Math.abs(n1 / d1 - x) > 1e-9 * x)
        return null;
    return `pulse${n1 === 1 ? '' : `*${n1}`}${d1 === 1 ? '' : `/${d1}`}`;
}
export function tapFor(meterSteps, pulses, unit, ratio) {
    const k = (ratio * meterSteps) / Math.max(1, pulses);
    const perBar = k * pulses;
    const whole = (x) => Math.abs(x - Math.round(x)) < 1e-9 && Math.round(x) > 0;
    const pow2 = (x) => whole(x) && Number.isInteger(Math.log2(Math.round(x))) && Math.round(x) <= 64;
    if (whole(1 / perBar))
        return Math.round(1 / perBar) === 1 ? '1m' : `1m/${Math.round(1 / perBar)}`;
    if (whole(perBar)) {
        if (pow2(k * unit) && Math.round(k * unit) > 1)
            return `${Math.round(k * unit)}n`;
        if (pow2((2 * k * unit) / 3))
            return `${Math.round((2 * k * unit) / 3)}t`;
    }
    return `pulse${chainOf(k)}`;
}
function chainOf(x) {
    if (Math.abs(x - 1) < 1e-9)
        return '';
    const r = fraction(x);
    return r ? (r[1] === 1 ? `*${r[0]}` : r[0] === 1 ? `/${r[1]}` : `*${r[0]}/${r[1]}`) : `*${+x.toFixed(6)}`;
}
const chainText = (chain) => chain.map((o) => `${o.op === '×' ? '*' : '/'}${o.n}`).join('');
function fraction(x) {
    for (let d = 1; d <= 64; d++) {
        const n = Math.round(x * d);
        if (n > 0 && Math.abs(n / d - x) < 1e-9)
            return [n, d];
    }
    return null;
}
const lapped = (st, k) => st.whole && k > 1 ? [...st.chain, { op: '×', n: k }] : st.chain;
export function clockCells(ctx, decls, given) {
    const { rateOf, error, warn, unknownCell, broken } = ctx;
    const cells = new Map(given);
    const clocks = new Map();
    const tempoOf = (d) => {
        const st = d.step;
        if (st?.kind !== 'driven' || st.whole || st.cycle || !cells.get(d.name)?.meter)
            return null;
        const t = decls.get(st.driver.name);
        const tc = cells.get(st.driver.name);
        if (t?.step?.kind !== 'rate' || t.step.whole || t.braid.kind !== 'blank' || !tc || tc.voice || tc.kit || tc.meter)
            return null;
        const r = rateOf(t.step);
        return r === null ? null : r * st.ratio;
    };
    for (const [name, d] of decls) {
        const c = cells.get(name);
        if (c?.voice && d.step?.kind === 'rate' && d.step.moves && typeof d.params.body !== 'string')
            error(`loop=${d.step.moves.range.join('..')}${d.step.moves.unit} * &…: a voice's pitch moves by pitch= (pitch=-1..1 * &k); a body's tuning moves so (body=fork loop=434..446hz * &k)`, d.step.moves.span);
        if (!c || c.voice || c.kit)
            continue;
        const tempo = tempoOf(d);
        if (tempo === null && d.step?.kind !== 'rate' && d.step?.kind !== 'env')
            continue;
        const r = tempo ?? rateOf(d.step);
        if (r === null || !d.step)
            continue;
        if (d.params.pulse !== undefined && (d.braid.kind !== 'scan' || typeof d.params.pulse !== 'string' || noteValue(d.params.pulse) === null))
            warn(`pulse= says the note value of a scan's entries (pulse=16n: sixteenths, its bpm counting quarters); ${d.braid.kind === 'scan' ? `${d.params.pulse} is not one (16n, 8t, 4n.)` : `on &${name}, not a scan, it does nothing`}`, d.paramSpans?.pulse ?? d.span);
        if (d.step.kind === 'rate' && d.step.moves && typeof d.params.motor === 'number')
            error(`${d.step.whole ? 'loop' : 'step'}= moved by cells and motor= on &${name}: a motor places the ${c.meter ? "meter's" : "line's"} time itself — one or the other`, d.step.moves.span);
        const driver = tempo !== null && d.step.kind === 'driven' ? decls.get(d.step.driver.name) : undefined;
        const moves = driver?.step?.kind === 'rate' ? driver.step.moves : undefined;
        if (moves?.range && d.step.kind === 'driven') {
            const ratio = d.step.ratio;
            if (typeof d.params.motor === 'number')
                error(`step=&${d.step.driver.name} moved by cells and motor= on &${name}: a motor places the meter's time itself — one or the other`, d.step.span);
            cells.set(name, {
                ...c,
                tempoMoves: { range: [rateIn(moves.range[0], moves.unit) * ratio, rateIn(moves.range[1], moves.unit) * ratio], factors: moves.factors.map((f) => f.name) },
            });
        }
        const lapped = tempo === null && d.step.whole;
        const perSecond = (lapped ? r * Math.max(1, c.steps) : r) * (lapped ? 1 : c.beat);
        const swingSpan = d.paramSpans?.swing ?? d.span;
        let swing;
        let swung = null;
        const share = (x) => String(x).replace(/^0\./, '.');
        if (typeof d.params.swing === 'number' && c.meter) {
            const m = c.meter;
            if (!d.swing) {
                const level = bareSwingLevel(m);
                const whole = level === null ? null : noteValue(level);
                const leans = whole !== null && swingLevelProblem(m, whole) === null;
                if (leans)
                    error(`swing=${share(d.params.swing)} on a meter needs the level it leans: swing=${level}:${share(d.params.swing)}`, swingSpan);
                else
                    warn(`swing=${share(d.params.swing)} leans the meter cell's own steps, and they are its beats, which swing never moves: name the level it leans, swing=8n:${share(d.params.swing)}`, swingSpan);
            }
            for (const l of (d.swing ?? []).filter((x) => x.share !== 0.5)) {
                const whole = noteValue(l.level);
                const problem = whole === null ? `${l.level} is not a note value (8n, 16n, 8t)` : swingLevelProblem(m, whole);
                if (problem)
                    warn(`swing=${l.level}:${share(l.share)} leans nothing on &${name}: ${problem}`, swingSpan);
            }
            swung = swungSteps(m);
        }
        else if (typeof d.params.swing === 'number' && d.swing)
            warn(`swing=${d.swing.map((l) => `${l.level}:${share(l.share)}`).join(',')} leans levels of a meter, and &${name} is not one: write swing=${share(d.params.swing)} (pairs of its steps)`, swingSpan);
        else if (typeof d.params.swing === 'number' && d.params.swing !== 0.5)
            swing = d.params.swing;
        clocks.set(name, { cell: name, perSecond, positional: isPositional(c), ...(swing !== undefined ? { swing } : {}), ...(swung ? { swung } : {}) });
    }
    for (const d of decls.values()) {
        if (d.step?.kind !== 'driven')
            continue;
        const drv = decls.get(d.step.driver.name);
        const c = drv && cells.get(drv.name);
        if (!drv || drv.step || !c || c.voice || c.kit || c.meter || clocks.has(drv.name))
            continue;
        clocks.set(drv.name, { cell: drv.name, perSecond: 1 / HELD_STEP, positional: false, held: true });
    }
    const drivers = new Set([...decls.values()].flatMap((d) => [
        ...(d.step?.kind === 'driven' ? [d.step.driver.name] : d.step?.kind === 'tap' && d.step.meter ? [d.step.meter.name] : []),
        ...Object.values(d.paramClocks ?? {}).flatMap((st) => (st.kind === 'tap' && st.meter ? [st.meter.name] : [])),
    ]));
    const timing = new Map();
    const stepping = [];
    const rooted = [...decls.values()].filter((d) => clocks.has(d.name) && cells.get(d.name)?.meter);
    const roots = rooted.filter((d) => !d.step?.whole);
    for (const d of roots.slice(1)) {
        const [root, c] = [cells.get(roots[0].name), cells.get(d.name)];
        const tap = derivedTap({ meter: root.meter, perSecond: clocks.get(root.name).perSecond }, { beat: c.beat, scan: !!c.scan, perSecond: clocks.get(d.name).perSecond });
        error(`&${d.name} is a second meter with a tempo of its own, and a piece has one (&${root.name}): a second meter is derived from it${tap ? `, step=${tap}` : ' by a tap (step=beat/2, step=pulse*5/4)'} — read as any meter is, and it follows &${root.name}'s tempo (decision 095)`, d.step?.span ?? d.span);
    }
    const meters = (roots.length ? roots : rooted).map((d) => d.name);
    const tapped = new Map();
    const mainMeter = () => meters[0] ?? null;
    const meterOfTap = (st, spelled, broke) => {
        const meter = st.meter?.name ?? mainMeter();
        if (!st.meter && meters.length > 1 && !roots.length) {
            error(`${spelled} names no meter, and the piece has ${meters.length} with a tempo of their own (${meters.map((m) => '&' + m).join(', ')}): name the one it taps, ${spelled.slice(0, spelled.indexOf('=') + 1)}&${meters[0]}:${spelled.slice(spelled.indexOf('=') + 1)} (decision 091)`, st.span);
            broke();
            return null;
        }
        if (!meter) {
            error(`${spelled} taps the piece's main meter, and it has none: write one (&bar meter("4/4") step=100bpm)`, st.span);
            broke();
            return null;
        }
        if (!decls.has(meter)) {
            unknownCell(meter, st.meter.span);
            broke();
            return null;
        }
        if (stepping.includes(meter)) {
            error(`step= loops back: ${[...stepping.slice(stepping.indexOf(meter)), meter].map((n) => '&' + n).join(' → ')}`, st.span);
            return null;
        }
        const d = timeOf(meter);
        const m = cells.get(meter)?.meter;
        if (!m || !d || d.clock !== meter) {
            error(`${spelled}: &${meter} is not a meter that keeps time — a tap reads a meter(…) or scan(…) with a tempo (&${meter} meter("4/4") step=100bpm)`, st.meter?.span ?? st.span);
            broke();
            return null;
        }
        return meter;
    };
    const tapOf = (name, st) => {
        const spelled = `${st.whole ? 'loop' : 'step'}=${st.meter ? `&${st.meter.name}:` : ''}${st.tap.written}`;
        const meter = meterOfTap(st, spelled, () => broken.add(name));
        if (!meter)
            return null;
        const m = cells.get(meter).meter;
        const own = st.whole ? (cells.get(name)?.steps ?? 0) : 1;
        if (own === 0) {
            error(`&${name} has no steps to loop`, st.span);
            return null;
        }
        const by = st.ratio * own;
        tapped.set(name, meter);
        const bars = st.restart?.bars ? Math.max(1, st.restart.n) : 1;
        const split = m.swing && Number.isInteger(by) && by > 1 ? by : 1;
        const key = tapClockName(meter, st.tap, bars) + (split > 1 ? `*${split}` : '');
        if (!clocks.has(key)) {
            const per = stepsPerPulse(m);
            const plain = tapPositions(m, st.tap, bars);
            const lapPulses = m.pulses * bars;
            const grids = plain.flatMap((p, i) => Array.from({ length: split }, () => ((plain[i + 1] ?? lapPulses) - p) / split));
            const fine = plain.flatMap((p, i) => Array.from({ length: split }, (_, k) => p + (k * ((plain[i + 1] ?? lapPulses) - p)) / split));
            const positions = fine.map((p, i) => swingAt(m, p, grids[i]) * per);
            const written = fine.map((p) => p * per);
            const lap = m.levels.length * bars;
            clocks.set(key, {
                cell: meter,
                perSecond: (clocks.get(meter).perSecond * positions.length) / lap,
                positional: false,
                tap: {
                    meter,
                    positions,
                    lap,
                    ...(cells.get(meter).swingMoves ? { written, grids } : written.some((w, i) => Math.abs(w - positions[i]) > 1e-12) ? { written } : {}),
                },
            });
        }
        const ratio = by / split;
        const c = cells.get(name);
        if ((c?.scan || c?.bend) && drivers.has(name)) {
            clocks.set(name, { cell: name, perSecond: clocks.get(key).perSecond * ratio, positional: true });
            return { clock: name, rate: 1 };
        }
        if (c?.meter && !c.scan && !c.bend && drivers.has(name)) {
            clocks.set(name, { cell: name, perSecond: clocks.get(key).perSecond * ratio * (st.whole ? 1 : c.beat), positional: isPositional(c) });
            return { clock: name, rate: 1 };
        }
        if (c && typeof decls.get(name)?.params.belt === 'number') {
            clocks.set(name, { cell: name, perSecond: clocks.get(key).perSecond * ratio, positional: false, belt: { driver: key, rate: ratio } });
            return { clock: name, rate: 1 };
        }
        return { clock: key, rate: ratio };
    };
    const leaned = (name, t) => {
        const d = decls.get(name);
        const c = cells.get(name);
        const share = d?.params.swing;
        if (!t || !d || !c || clocks.has(name) || c.meter || c.voice || typeof share !== 'number')
            return t;
        if (d.swing) {
            warn(`swing=${d.swing.map((l) => `${l.level}:${l.share}`).join(',')} leans levels of a meter, and &${name} is not one: write swing=${String(share).replace(/^0\./, '.')} (pairs of its steps)`, d.paramSpans?.swing ?? d.span);
            return t;
        }
        const key = `${name}:swing`;
        clocks.set(key, { cell: name, perSecond: clocks.get(t.clock).perSecond * t.rate, positional: false, lean: { driver: t.clock, rate: t.rate, share } });
        return { clock: key, rate: 1 };
    };
    const timeOf = (name) => {
        if (timing.has(name))
            return timing.get(name);
        if (clocks.has(name)) {
            timing.set(name, { clock: name, rate: 1 });
            return timing.get(name);
        }
        const st = decls.get(name)?.step;
        if (st?.kind === 'tap' && !cells.get(name)?.voice) {
            stepping.push(name);
            const t = leaned(name, tapOf(name, st));
            stepping.pop();
            timing.set(name, t);
            return t;
        }
        if (!st || st.kind !== 'driven' || cells.get(name)?.voice) {
            timing.set(name, null);
            return null;
        }
        const drv = st.driver.name;
        const what = st.whole ? 'loop=' : 'step=';
        let result = null;
        if (!decls.has(drv))
            unknownCell(drv, st.driver.span);
        else if (stepping.includes(drv) || drv === name)
            error(`${what} loops back: ${[...stepping.slice(stepping.indexOf(drv)), name, drv].map((n) => '&' + n).join(' → ')}`, st.span);
        else if (cells.get(drv)?.voice)
            error(`&${drv} is a voice: it moves at audio rate`, st.driver.span);
        else {
            stepping.push(name);
            const d = timeOf(drv);
            stepping.pop();
            const lap = cells.get(drv)?.steps ?? 0;
            const own = cells.get(name)?.steps ?? 0;
            if (d && !st.whole && !st.cycle && cells.get(drv)?.meter && clocks.has(drv)) {
                const m = cells.get(drv).meter;
                const tap = tapFor(m.levels.length, m.pulses, decls.get(drv)?.step?.kind === 'rate' ? m.unit : 0, st.ratio);
                error(`step=&${drv}${chainText(st.chain)}: a line taps a meter by pulse, beat or a note value, never its cell's own steps (step=${mainMeter() === drv ? '' : `&${drv}:`}${tap})`, st.span);
            }
            if (!d)
                warn(`&${drv} never moves, so &${name} stands still — give &${drv} a rate (step=84bpm) or ${what}&cell`, st.driver.span);
            else if (st.cycle && lap === 0)
                error(`&${drv} has no cycle to count`, st.driver.span);
            else if (st.whole && own === 0)
                error(`&${name} has no steps to loop`, st.span);
            else {
                result = { clock: d.clock, rate: (d.rate * st.ratio * (st.whole ? own : 1)) / (st.cycle ? lap : 1) };
                const c = cells.get(name);
                if (c && (c.scan || c.bend) && drivers.has(name) && !st.whole) {
                    clocks.set(name, { cell: name, perSecond: clocks.get(d.clock).perSecond * result.rate, positional: true });
                    result = { clock: name, rate: 1 };
                }
                else if (c && typeof decls.get(name)?.params.belt === 'number' && !st.whole) {
                    clocks.set(name, { cell: name, perSecond: clocks.get(d.clock).perSecond * result.rate, positional: false, belt: { driver: d.clock, rate: result.rate } });
                    result = { clock: name, rate: 1 };
                }
            }
        }
        result = leaned(name, result);
        timing.set(name, result);
        return result;
    };
    for (const c of [...cells.values()]) {
        const t = timeOf(c.name);
        const st = decls.get(c.name)?.step;
        const meter = tapped.get(c.name);
        const step = st?.kind === 'tap' ? (t && meter ? { driver: meter, cycle: false, whole: false, chain: lapped(st, c.steps), tap: st.tap.written } : null) : c.step;
        if (t)
            cells.set(c.name, { ...c, clock: t.clock, rate: t.rate, step });
        else if (step !== c.step)
            cells.set(c.name, { ...c, step });
    }
    for (const d of decls.values())
        for (const [key, st] of Object.entries(d.paramClocks ?? {})) {
            const c = cells.get(d.name);
            const time = st.kind === 'tap' ? tapLength(key, st) : st.kind === 'driven' ? turnLength(key, st) : null;
            if (!c || !time)
                continue;
            const seconds = +time.seconds.toFixed(6);
            const slot = d.map?.kind === 'adsr' ? SLOTS.adsr.indexOf(key) : -1;
            const { [key]: _, ...moving } = c.paramCells;
            const moves = movesTempo(time.clock);
            if (moves && !MOVING_PARAMS.has(key) && slot < 0)
                warn(`${key}= is a time of a tempo that cells move, and stays as long as it is at the start: ${stillBecause(key)}`, st.span);
            cells.set(d.name, {
                ...c,
                ...(slot < 0
                    ? { params: { ...c.params, [key]: seconds }, ...(key === 'glide' ? { glide: seconds } : {}) }
                    : { units: c.units.map((u, i) => (i === slot && u.atom.kind === 'note' ? { ...u, atom: { ...u.atom, value: seconds } } : u)) }),
                paramClocks: { ...c.paramClocks, [key]: time.step },
                paramCells: moves && (MOVING_PARAMS.has(key) || slot >= 0) ? { ...moving, [key]: { range: null, factors: [], length: { clock: time.clock, seconds: time.seconds } } } : moving,
            });
        }
    function movesTempo(clock) {
        let c = cells.get(meterUnder(clocks, clock));
        for (let depth = 0; depth < 16 && c; depth++) {
            if (c.tempoMoves)
                return true;
            if (!c.step || c.step.cycle)
                return false;
            c = cells.get(c.step.driver);
        }
        return false;
    }
    function tapLength(key, st) {
        const meter = meterOfTap(st, `${key}=${st.meter ? `&${st.meter.name}:` : ''}${st.tap.written}`, () => { });
        if (!meter)
            return null;
        const m = cells.get(meter).meter;
        const barSeconds = m.levels.length / clocks.get(meter).perSecond;
        const step = st.tap.kind === 'note' ? (st.tap.whole * m.unit * barSeconds) / m.pulses : barSeconds / tapPositions(m, st.tap, 1).length;
        return { seconds: 1 / (st.ratio / step), clock: meter, step: { driver: meter, cycle: false, whole: false, chain: st.chain, tap: st.tap.written } };
    }
    function turnLength(key, st) {
        const name = st.driver.name;
        const drv = timeOf(name);
        if (!drv) {
            if (cells.has(name))
                error(CLOCKED_PARAMS.has(key)
                    ? `${key}=&${name}: that cell keeps no time, and a cell alone here is its clock (for what it holds, a range: ${key}=0..1 * &${name})`
                    : `${key}=&${name}: that cell keeps no time: give it a rate (step=2), or write the seconds`, st.span);
            else
                unknownCell(name, st.driver.span);
            return null;
        }
        const lap = st.cycle ? cells.get(name).steps : 1;
        if (lap === 0) {
            error(`&${name} has no cycle to count`, st.driver.span);
            return null;
        }
        const perSecond = (clocks.get(drv.clock).perSecond * drv.rate * st.ratio) / lap;
        return { seconds: 1 / perSecond, clock: drv.clock, step: { driver: name, cycle: st.cycle, whole: false, chain: st.chain } };
    }
    return { cells, clocks, mainMeter: mainMeter(), meters };
}
