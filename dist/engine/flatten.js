import { pickLabel } from "./ast.js";
import { ROOT, MAX_EVENTS, pickIndices, pickSteps } from "./program.js";
import { entries, isRelativePick, positionOf, resolveIn, rootOf, shiftedUnits } from "./helix.js";
import { placed, whole } from "./subseq.js";
export function unitsFor(result, name, shifts, pick, table, extra = 0, climbs = true) {
    if (!pick)
        return shiftedUnits(result, name, shifts(name) + extra, table, climbs);
    const all = shiftedUnits(result, name, pick.abs ? 0 : shifts(name), table);
    return (pickIndices(all.length, pick) ?? []).map((i) => all[i]);
}
export const stepsOf = (result, name, pick) => pickSteps(result.cells.get(name), pick) ?? 0;
const pickKey = (p, shift = 0) => (!p ? `>${shift}` : pickLabel(p));
export function degreeOf(result, table, tableShift, position, shifts) {
    const c = result.cells.get(table);
    if (!c || c.root)
        return null;
    const n = Math.max(1, entries(result, table, shifts(table) + tableShift, true).length);
    const at = (d, alter = 0) => resolveIn(result, table, tableShift, d, alter, shifts).position;
    const near = (a, b) => Math.abs(a - b) < 1e-6;
    let d = 0;
    const limit = 16 * n;
    while (d < limit && at(d + 1) <= position + 1e-6)
        d++;
    while (d > -limit && at(d) > position + 1e-6)
        d--;
    if (near(at(d), position))
        return { value: d, alter: 0 };
    if (at(d) > position || at(d + 1) <= position)
        return null;
    for (let alter = 1; alter <= 12; alter++) {
        const p = at(d, alter);
        if (near(p, position))
            return { value: d, alter };
        if (p > position)
            break;
    }
    return null;
}
export class ExpansionLimit extends Error {
}
function octaveOf(result, table, tableShift, shifts) {
    const c = result.cells.get(table);
    if (!c)
        return 12;
    if (c.root)
        return c.cycle;
    return Math.max(1, entries(result, table, shifts(table) + tableShift, true).length);
}
function voiced(result, events, voicing, shifts) {
    const stacks = new Map();
    events.forEach((e, i) => {
        const key = `${Math.round(e.step * 1e9)}|${e.laps ? `${e.laps.of}/${e.laps.is}` : ''}|${e.chosen ? JSON.stringify(e.chosen) : ''}|${e.ratchets?.some((r) => r.within) ? JSON.stringify(e.ratchets) : ''}`;
        const at = stacks.get(key);
        if (at)
            at.push(i);
        else
            stacks.set(key, [i]);
    });
    const moved = events.map(() => 0);
    const pitch = (i) => {
        const e = events[i];
        return resolveIn(result, e.table, e.tableShift, e.value + moved[i], e.alter, shifts).position + (e.transpose ?? 0);
    };
    const octave = (i) => octaveOf(result, events[i].table, events[i].tableShift, shifts);
    for (const tones of stacks.values())
        for (const v of voicing) {
            const order = () => tones
                .map((i, j) => ({ i, j, p: v.mul * pitch(i) }))
                .sort((a, b) => a.p - b.p || a.j - b.j)
                .map((t) => t.i);
            const by = (i, octaves) => (moved[i] = moved[i] + v.mul * octaves * octave(i));
            if (v.kind === 'invert')
                for (let k = 0; k < Math.abs(v.n); k++)
                    v.n > 0 ? by(order()[0], 1) : by(order().at(-1), -1);
            else if (v.kind === 'drop') {
                const top = order().reverse()[v.n - 1];
                if (v.n > 0 && top !== undefined)
                    by(top, -1);
            }
            else
                order().forEach((i, j) => j % 2 === 1 && by(i, v.n));
        }
    return events.map((e, i) => {
        const d = moved[i];
        if (d === 0)
            return e;
        return {
            ...e,
            value: e.value + d,
            ...(e.via ? { via: { ...e.via, add: e.via.add + d } } : {}),
            ...(e.options ? { options: e.options.map((o) => ({ ...o, value: o.value + d })) } : {}),
        };
    });
}
export function voicedTones(tones, voicing) {
    const out = [...tones];
    for (const v of voicing) {
        const order = () => out.map((_, i) => i).sort((a, b) => v.mul * (out[a] - out[b]) || a - b);
        const by = (i, octaves) => (out[i] = out[i] + v.mul * octaves * 12);
        if (!out.length)
            return out;
        if (v.kind === 'invert')
            for (let k = 0; k < Math.abs(v.n); k++)
                v.n > 0 ? by(order()[0], 1) : by(order().at(-1), -1);
        else if (v.kind === 'drop') {
            const top = order().reverse()[v.n - 1];
            if (v.n > 0 && top !== undefined)
                by(top, -1);
        }
        else
            order().forEach((i, j) => j % 2 === 1 && by(i, v.n));
    }
    return out;
}
export function flatten(result, root, shifts, rootPick = null, silent = () => false, rootShift = 0, rootCtx = ROOT, climbs = true) {
    const memo = new Map();
    const walk = (name, pick, extra, ctx, ctxShift) => {
        const cell = result.cells.get(name);
        const table = cell.root ? name : (cell.over ?? ctx);
        const tShift = cell.root ? 0 : cell.over ? cell.overShift : ctxShift;
        const key = `${name}|${pickKey(pick, extra)}|${table}|${tShift}`;
        const hit = memo.get(key);
        if (hit)
            return hit;
        const out = [];
        if (cell.sum && !silent(name))
            out.push({ step: 0, duration: 1, value: 0, alter: 0, cell: name, table, tableShift: tShift, reads: name });
        else if (!silent(name)) {
            const reads = isRelativePick(result, name, pick) ? pickIndices(result.cells.get(name).units.length, pick) : null;
            const units = unitsFor(result, name, shifts, pick, table, extra, climbs);
            const unit = (x) => (x.kind === 'ref' ? stepsOf(result, x.name, x.pick) || 1 : 1);
            const leaf = (x, at, dur) => {
                if (x.kind !== 'ref')
                    return whole(x, at, dur);
                const k = dur / unit(x);
                const inner = walk(x.name, x.pick, x.shift, table, tShift);
                const late = inner.some((e) => e.plus?.some((s) => s.terms.length));
                const stacks = !x.voicing ? inner : late ? inner.map((e) => ({ ...e, voiced: [...(e.voiced ?? []), ...x.voicing] })) : voiced(result, inner, x.voicing, shifts);
                return stacks.map((e) => ({
                    atom: { kind: 'spliced', e, ref: x },
                    at: at + e.step * k,
                    dur: e.duration * k,
                    of: e.laps?.of ?? 1,
                    is: e.laps?.is ?? 0,
                    ...(e.ratchets ? { ratchets: e.ratchets } : {}),
                    chances: [],
                    picks: (e.chosen ?? []).map((c) => ({ ...c, at: at + c.at * k })),
                }));
            };
            for (const { atom: a, at, dur, chances, ratchets, top, level, laps, chosen } of placed(units, unit, leaf, `${name}:`)) {
                const ev = {
                    step: at,
                    duration: dur,
                    cell: name,
                    table,
                    tableShift: tShift,
                    ...(reads ? { via: { cell: name, index: reads[top], ctx: table, mul: 1, add: 0 } } : {}),
                    ...(laps ? { laps } : {}),
                    ...(chosen ? { chosen } : {}),
                    ...(ratchets ? { ratchets } : {}),
                };
                const line = cell.chanceFrom ? [cell.chanceFrom] : [];
                const drop = chances.flatMap((c) => (typeof c === 'number' ? [c] : c === null && !line.length ? [cell.chance ?? 0.5] : []));
                const moving = chances.flatMap((c) => typeof c === 'string' ? [{ from: [c, ...line], otherwise: cell.chance }] : c === null && line.length ? [{ from: line, otherwise: cell.chance }] : []);
                const odds = {
                    ...(!drop.length && !moving.length ? {} : { chance: drop.length === 1 ? drop[0] : 1 - drop.reduce((keep, c) => keep * (1 - c), 1) }),
                    ...(moving.length ? { chanceReads: moving } : {}),
                    ...(level === undefined ? {} : { level }),
                };
                const pitch = (semis) => ({
                    ...ev,
                    table: rootOf(result, table),
                    tableShift: 0,
                    value: Math.round(positionOf(result, rootOf(result, table), semis) * 1e6) / 1e6,
                    alter: 0,
                    ...(table !== rootOf(result, table) ? { named: { table, tableShift: tShift } } : {}),
                });
                if (a.kind === 'note')
                    out.push(a.pitched ? { ...pitch(a.value), ...odds } : { ...ev, value: a.value, alter: a.alter, ...odds });
                else if (a.kind === 'chord')
                    a.notes.forEach((v, j) => {
                        const own = a.levels?.[j];
                        const lv = { ...(own === undefined ? {} : { level: own * (level ?? 1) }), ...(a.notes.length > 1 ? { tone: { at: j, of: a.notes.length } } : {}) };
                        out.push(a.pitched?.[j] ? { ...pitch(v), ...odds, ...lv } : { ...ev, value: v, alter: a.alters[j], ...odds, ...lv });
                    });
                else if (a.kind === 'choice')
                    out.push({ ...ev, value: a.values[0], alter: a.alters[0], ...odds, options: a.values.map((v, j) => ({ value: v, alter: a.alters[j] })) });
                else if (a.kind === 'spliced') {
                    const { e, ref } = a;
                    const up = ref.transpose ?? 0;
                    const m = ref.values;
                    const { laps: _laps, chosen: _chosen, ratchets: _ratchets, ...spliced } = e;
                    const degree = m && e.named ? degreeOf(result, e.named.table, e.named.tableShift, e.value, shifts) : null;
                    const { named: _named, ...unnamed } = spliced;
                    const own = degree ? { ...unnamed, table: e.named.table, tableShift: e.named.tableShift, value: degree.value, alter: degree.alter } : spliced;
                    out.push({
                        ...own,
                        ...(m
                            ? {
                                value: m.mul * own.value + m.add,
                                alter: m.mul * own.alter,
                                ...(e.options ? { options: e.options.map((o) => ({ value: m.mul * o.value + m.add, alter: m.mul * o.alter })) } : {}),
                                ...(e.via ? { via: { ...e.via, mul: (m.mul * e.via.mul), add: m.mul * e.via.add + m.add } } : {}),
                            }
                            : {}),
                        step: at,
                        duration: dur,
                        ...(laps ? { laps } : {}),
                        ...(chosen ? { chosen } : {}),
                        ...(ratchets ? { ratchets } : {}),
                        ...(odds.chance === undefined ? {} : { chance: e.chance === undefined ? odds.chance : 1 - (1 - e.chance) * (1 - odds.chance) }),
                        ...(moving.length ? { chanceReads: [...moving, ...(e.chanceReads ?? [])] } : {}),
                        ...(up || e.transpose ? { transpose: (e.transpose ?? 0) + up } : {}),
                        ...(level !== undefined ? { level: (e.level ?? 1) * level } : {}),
                        ...(cell.on && !own.on && !result.cells.get(own.cell)?.on ? { on: cell.on } : {}),
                    });
                }
                if (out.length > MAX_EVENTS)
                    throw new ExpansionLimit(name);
            }
        }
        if (cell.lead || cell.each || cell.tie) {
            const words = { ...(cell.lead ? { lead: cell.lead } : {}), ...(cell.each ? { each: true } : {}), ...(cell.tie ? { tie: true } : {}) };
            out.forEach((e, i) => (out[i] = { ...e, words: { ...e.words, ...words } }));
        }
        const plus = cell.plus;
        if (plus)
            out.forEach((e, i) => (out[i] = { ...e, plus: [...(e.plus ?? []), plus] }));
        memo.set(key, out);
        return out;
    };
    return [...walk(root, rootPick, rootShift, rootCtx, 0)].sort((a, b) => a.step - b.step || a.value - b.value);
}
export function tapped(result, e, shifts) {
    if (!e.via)
        return { value: e.value, alter: e.alter };
    const u = shiftedUnits(result, e.via.cell, shifts(e.via.cell), e.via.ctx)[e.via.index];
    return u?.atom.kind === 'note' ? { value: e.via.mul * u.atom.value + e.via.add, alter: e.via.mul * u.atom.alter } : { value: e.value, alter: e.alter };
}
