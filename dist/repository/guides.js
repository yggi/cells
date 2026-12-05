import { eventsBetween } from "../engine/realize.js";
import { compileSource } from "../engine/compile.js";
import { signatureOf } from "../engine/use.js";
import { resolveSeed } from "./library.js";
export const GUIDE_CHANNEL = 15;
export const GUIDE_REGISTER = 'C4';
const GUIDE_LEVEL = 0.8;
const WORD = /^[A-Za-z][A-Za-z0-9]*$/;
function linesOf(g, resolve) {
    const channel = g.channel ?? GUIDE_CHANNEL;
    const port = g.port ?? 1;
    const level = g.level ?? GUIDE_LEVEL;
    const where = `guide ${JSON.stringify(g.name)}`;
    if (!WORD.test(g.name))
        throw new Error(`${where}: its name is a word of letters and digits, as a cell's`);
    if (!WORD.test(g.over))
        throw new Error(`${where}: over=${JSON.stringify(g.over)} is a cell's name, bare (key, harm)`);
    if (!Number.isInteger(channel) || channel < 1 || channel > 16)
        throw new Error(`${where}: channel ${channel} is not 1–16`);
    if (!Number.isInteger(port) || port < 1)
        throw new Error(`${where}: port ${port} is not a slot (1, 2, …)`);
    if (!Number.isFinite(level) || level < 0)
        throw new Error(`${where}: level ${level} is not 0 or more`);
    const text = resolve(g.id);
    const signature = text === null ? null : signatureOf(text);
    if (!signature)
        throw new Error(`${where}: ${g.id} is ${text === null ? 'no fragment the resolver gives' : 'no template (a guide is a line taken by its signature)'}`);
    if (signature.main === null)
        throw new Error(`${where}: ${g.id} has no main parameter, the cell of the score it reads`);
    const head = signature.names[0].slice(1);
    const args = Object.entries(g.args ?? {});
    for (const [k, v] of args) {
        if (!signature.optional.includes(`&${k}`))
            throw new Error(`${where}: ${g.id} takes no ${k}= (its optional parameters: ${signature.optional.join(', ') || 'none'})`);
        if (!/^[A-Za-z0-9.#-]+$/.test(String(v)))
            throw new Error(`${where}: ${k}=${JSON.stringify(v)} is not a number or a word`);
    }
    const taken = args.length ? `${g.id}(${args.map(([k, v]) => `${k}=${v}`).join(', ')})` : g.id;
    return [
        `&${g.name}Line=${head} from ${taken} &${g.over}`,
        `&${g.name}V loop=${GUIDE_REGISTER}`,
        `&${g.name} map=midi(${channel}, ${port}) [&${g.name}Line * &${g.name}V * ${level}]`,
    ];
}
export function guideLines(guides, resolve = resolveSeed) {
    const names = new Set();
    for (const g of guides) {
        if (names.has(g.name))
            throw new Error(`guide ${JSON.stringify(g.name)}: two guides of one name`);
        names.add(g.name);
    }
    return guides.flatMap((g) => linesOf(g, resolve)).join('\n');
}
export function withGuides(score, guides, resolve = resolveSeed) {
    if (!guides.length)
        return score;
    const lines = guideLines(guides, resolve);
    const card = soundCard(score, resolve, lines);
    return [score, ...(card ? [card] : []), lines].join('\n');
}
const unused = (texts, base) => {
    const taken = new Set(texts.flatMap((t) => t.match(/[A-Za-z_]\w*/g) ?? []));
    let name = base;
    for (let k = 2; taken.has(name); k++)
        name = `${base}${k}`;
    return name;
};
function soundCard(score, resolve, lines) {
    const result = compileSource(score, undefined, { resolve });
    const builtin = result.builtinCard === undefined ? undefined : result.cells.get(result.builtinCard);
    if (!builtin?.mix?.length)
        return null;
    const postgain = builtin.params.postgain;
    return `&${unused([score, lines], 'guidesSound')} map=sample${postgain === undefined ? '' : ` postgain=${postgain}`} [${builtin.mix.map((m) => `&${m.voice.name}`).join(', ')}]`;
}
export function guideOf(note, guides) {
    const names = new Set(guides.map((g) => g.name));
    return note.midi?.find((m) => names.has(m.card))?.card ?? null;
}
const EPS = 1e-6;
export const HOLD_SECONDS = 60;
const strikesAgain = (prior, at) => Math.floor((prior + EPS) / HOLD_SECONDS) !== Math.floor((at + EPS) / HOLD_SECONDS);
export function holdGuides(plan, notes, guides) {
    const holding = guides.filter((g) => g.hold);
    if (!holding.length)
        return [...notes];
    const plans = new Map(holding.map((g) => [g.name, { ...plan, tracks: plan.tracks.filter((t) => t.output.midi?.some((m) => m.card === g.name)), drones: [] }]));
    const between = (name, from, to) => eventsBetween(plans.get(name), from, to).filter((e) => guideOf(e, [{ name }]) === name);
    const keysOf = (chord) => chord
        .map((e) => Math.round(1200 * Math.log2(e.freq)))
        .sort((a, b) => a - b)
        .join();
    const chordAt = (name, at) => between(name, at - EPS, at + EPS);
    const before = (name, at, length) => {
        for (let span = length;; span *= 2) {
            const notes = between(name, Math.max(0, at - span), at - EPS);
            if (notes.length) {
                const last = Math.max(...notes.map((e) => e.at));
                const chord = notes.filter((e) => Math.abs(e.at - last) < EPS);
                return chord.every((e) => Math.abs(e.at + e.dur - at) < EPS) ? chord : [];
            }
            if (at - span <= 0 || span > HOLD_SECONDS)
                return [];
        }
    };
    const heldOf = (name, at, chord) => {
        const keys = keysOf(chord);
        const prior = before(name, at, chord[0].dur);
        if (prior.length && keysOf(prior) === keys && !strikesAgain(prior[0].at, at))
            return [];
        let step = at;
        let end = at + chord[0].dur;
        for (;;) {
            const next = chordAt(name, end);
            if (!next.length || keysOf(next) !== keys || strikesAgain(step, next[0].at))
                break;
            step = next[0].at;
            end = step + next[0].dur;
        }
        return chord.map((e) => ({ ...e, dur: end - e.at }));
    };
    const out = [];
    const done = new Set();
    for (const e of notes) {
        const name = guideOf(e, holding);
        if (name === null) {
            out.push(e);
            continue;
        }
        const id = `${name} ${e.at}`;
        if (done.has(id))
            continue;
        done.add(id);
        out.push(...heldOf(name, e.at, chordAt(name, e.at)));
    }
    return out;
}
