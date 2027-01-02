import { compileSource } from "./compile.js";
import { voiceGrooves } from "./compiler/declare.js";
import { context } from "./compiler/context.js";
import { SORT_RULES } from "./compiler/sorts.js";
import { hasThrough } from "./through.js";
import { parse } from "./parser/index.js";
import { stripComment } from "./parser/scanner.js";
import { DEFAULT_ENV } from "./program.js";
import { expand } from "./use.js";
import { CORE, PARAMS } from "./attributes.js";
export const STUBS = new Set([
    ...Object.keys(CORE)
        .filter((k) => CORE[k].stub)
        .map((k) => `attribute ${k}`),
    ...Object.keys(PARAMS)
        .filter((k) => PARAMS[k].stub)
        .map((k) => `parameter ${k}`),
]);
export const PENDING = new Set([
    'mix (a >= b)',
    'attribute on',
    'attribute snap',
    'line word=n',
    'reference invert(&name, n)',
    'line tie',
    'line lead',
    'line lead=lo..hi',
    'line each',
    'parameter compressorkey',
    'parameter begin',
    'parameter end',
    'parameter root',
    'parameter range',
    'free free(v, lo..hi, unit=bpm)',
    'map map=lin',
    'parameter play',
    'rate step=lo..hi * &x',
    'map map=style [&x + &(map=style …)] ± r',
    'free free(…, label="name")',
]);
export function formKey(e) {
    if (e.section === 'attribute' || e.section === 'parameter')
        return `${e.section} ${e.form.split('=')[0]}`;
    if (e.section === 'sort')
        return `sort ${e.form}: ${e.means.split(/[(:.]/)[0].trim().toLowerCase()}`;
    return `${e.section} ${e.form.split(' · ')[0]}`;
}
export const TIERS = [
    {
        name: 'Steps and sound',
        concept: 'a voice and the sound card; steps: numbers, rests, holds, repeats, a rate; notes on the cells, and tags that cluster them',
        forms: [
            'line &name …',
            'line &name label="…"',
            'line # …',
            'step n',
            'step ~',
            'modifier x@n',
            'step _',
            'modifier x!n',
            'reference &name',
            'attribute step',
            'attribute loop',
            'attribute map',
            'attribute label',
            'attribute about',
            'attribute tags',
            'rate step=r',
            'rate loop=NAME',
            'map map=sample',
            'parameter s',
            'parameter postgain',
            'mix [a, b, …]',
            'mix p * s',
            'mix n',
            'sort signal: a sound parameter',
            'sort pitch: anything else',
        ],
    },
    {
        name: 'Time and voice',
        concept: "a clock: a bar (&bar from bar 120bpm, the library's), its taps (step=4n, step=pulse, step=1m), step=&x, /2 and *2, a tempo marking; a voice: a source and an envelope; filters (low-pass, high-pass, band-pass and their model) and effects, a vibrato",
        forms: [
            'parameter part',
            'line &x from id(name=…) …',
            'rate nbpm',
            'rate step=&x',
            'rate step=&x*n',
            'rate step=16n',
            'rate step=free(r, lo..hi)',
            'free free(marking)',
            'attribute env',
            'reference &( … )',
            'map map=adsr a d s r',
            'attribute pitch',
            'line hold',
            'parameter lpf',
            'parameter lpq',
            'parameter hpf',
            'parameter bpf',
            'parameter bpq',
            'parameter ftype',
            'parameter hpq',
            'parameter lpkey',
            'parameter hpkey',
            'parameter bpkey',
            'parameter low',
            'parameter lowf',
            'parameter mid',
            'parameter midf',
            'parameter midq',
            'parameter high',
            'parameter highf',
            'parameter room',
            'parameter delay',
            'parameter delaytime',
            'parameter delayfeedback',
            'parameter distort',
            'parameter crush',
            'parameter compressor',
            'parameter compressorRatio',
            'parameter compressorKnee',
            'parameter compressorAttack',
            'parameter compressorRelease',
        ],
    },
    {
        name: 'Melody and harmony',
        concept: 'tables: over=, scale() and a scan of steps, shift=; a key on its tonic, the library key (&key from diatonic(mode=minor) &tonic, #699); show= and size=; motifs: splicing, reuse, degrees (^n); chords and a progression: accidentals, a sum of pitches',
        forms: [
            'attribute over',
            'attribute shift',
            'attribute show',
            'attribute size',
            'generator scale(name)',
            'generator scan(i …)',
            'step &x',
            'reference &name^n',
            'step [a, b, c]',
            'step n#',
            'mix a + b',
            'mix ( … )',
            'generator up(n)',
            'generator figure(kind, n)',
            'line gaps',
        ],
    },
    {
        name: 'Rhythm and feel',
        concept: 'meter and feel: a bent bar, gates; drums: a groove of voices, ratchets, a subsequence, euclid, a kit; swing: swing= on a meter, a share of each pair at a level, a slider from straight to hard; a bent bar: bend= gives the eighths of a meter the lengths of a table; Strudel spelling: <a b c>, x/n, x(k,n,r), legato=',
        forms: [
            'map map=amp',
            'sort volume: map=amp, map=db or map=adsr',
            'step &voice (stepped)',
            'modifier x*n',
            'step [a b c]',
            'generator euclid(k, n)',
            'sort signal: a pattern read through a kit',
            'parameter oneshot',
            'parameter note',
            'modifier &x:0:gain',
            'rate step=pulse',
            'rate step=&m:16n',
            'parameter pulse',
            'parameter swing',
            'free free(v, lo..hi)',
            'parameter bend',
            'step <a b c>',
            'modifier x/n',
            'modifier x(k,n,r)',
            'parameter legato',
            'generator meter("sig")',
            'reference &name.beat',
            'reference &name.step',
        ],
    },
    {
        name: 'Development',
        concept: 'canon: a theme shifted; mirrors: retrograde, slices, picks, transposing, inverse(); variations: a copy changed where it says (base=, =); chance and choice; turning tables: stride=, cycle(&x), where they come round (%n), the circle of fifths, even(k, n), the generator under them; arrangement: sections stepped by the bar, a selector, laps=, off',
        forms: [
            'parameter role',
            'parameter gain',
            'reference &name[<<n]',
            'reference &name[i]',
            'reference &name[a:b]',
            'reference &name^$n',
            'reference inverse(&name)',
            'line mirror',
            'attribute base',
            'step =',
            'modifier x?',
            'step [a|b|c]',
            'attribute chance',
            'attribute seed',
            'attribute stride',
            'rate step=cycle(&x)',
            'rate step=x%n',
            'generator fifths()',
            'generator even(k, n)',
            'line &sections step=&bar &a &b',
            'attribute laps',
            'line off',
            'line … +',
        ],
    },
    {
        name: 'Sound and tuning',
        concept: 'stereo: pan=; waveforms from braids: audio rates, sin(), ramps, tables, an instrument; moving parameters: a filter that opens, a fade in decibels; tuning: grids; free(): sliders and named choices; a style the voices read; a level a cell names, a number or a sum',
        forms: [
            'parameter pan',
            'parameter glide',
            'sort wave: a braid turning at an audio rate',
            'generator sin(n)',
            'generator white(n)',
            'line ramp',
            'line edge',
            'attribute helix',
            'sort plain: ramp',
            'map map=&table',
            'rate nhz',
            'rate nk',
            'sort signal: a mix',
            'map map=db',
            'map map=edo',
            'map map=ed(r)',
            'map map=ratios',
            'step n/d',
            'free free(v, lo..hi, "names")',
            'mix free(v, lo..hi)',
            'map map=style',
            'attribute style',
            'reference &name[slot]',
            'sort plain: a cell that is one number and nothing else',
            'sort plain: a sum of values',
        ],
    },
    {
        name: 'Physics',
        concept: 'FM; a motor; a belt; a resonator; resonators that answer: coupled, excited; a scope',
        forms: [
            'parameter fm',
            'parameter ratio',
            'parameter index',
            'parameter motor',
            'parameter mass',
            'parameter friction',
            'parameter wind',
            'parameter belt',
            'parameter damping',
            'parameter slip',
            'parameter body',
            'parameter ring',
            'parameter hard',
            'parameter board',
            'parameter coupling',
            'parameter couple',
            'parameter excite',
            'parameter scope',
            'parameter fold',
            'parameter bins',
            'parameter channels',
        ],
    },
    {
        name: 'Tape, text and time',
        concept: 'a tape; a sound tape: worn, wandering heads; a chain of processors on a voice’s line; text: spell(); clock time and a law',
        forms: [
            'parameter write',
            'parameter length',
            'parameter erase',
            'parameter read',
            'parameter at',
            'parameter wow',
            'parameter varispeed',
            'sort signal: a read head of a sound tape',
            'parameter tone',
            'parameter drive',
            'parameter hiss',
            'parameter print',
            'parameter printgap',
            'parameter dropout',
            'parameter wander',
            'parameter wanderhz',
            'line … through id(cell=…)',
            'generator spell("text", &table, "names")',
            'free free("text")',
            'rate nmin',
            'rate nh',
            'rate nd',
            'rate nwk',
            'parameter anchor',
        ],
    },
    {
        name: 'Gates, performing and MIDI',
        concept: 'a gate: a product with a name (notes with their levels named too), how far its performer plays from what is written, and a role, the gates that play it; a braid left to the performer, recorded from the keys; a MIDI card, its entries channels',
        forms: [
            'gate play=&x',
            'gate level=&a*&b*n',
            'parameter level',
            'gate [&a, &b]',
            'sort pitch: a product with no sound in it and a pitch',
            'parameter licence',
            'parameter accents',
            'map map=role',
            'free free(0 2 4 ~ …)',
            'map map=midi',
            'map map=midi(c)',
            'parameter program',
            'parameter bank',
            'parameter ccN',
        ],
    },
];
const TEMPO_MARKINGS = /free\(\s*(largo|larghetto|adagio|andante|moderato|allegro|vivace|presto)\s*[,)]/;
const UNIT_AFTER = /^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(bpm|hz|min|wk|h|d|k)\b/;
export function formsUsed(source, options = {}) {
    const used = new Set();
    const use = (k) => used.add(k);
    const parsed = parse(source);
    const decls = new Map(parsed.cells.map((d) => [d.name, d]));
    const lines = source.split('\n');
    const textOf = (sp) => (lines[sp.line - 1] ?? '').slice(sp.col - 1, sp.col - 1 + sp.len);
    let code = '';
    for (const raw of lines) {
        const line = stripComment(raw);
        if (line !== raw)
            use('line # …');
        if (/[+*,[]\s*$/.test(line))
            use('line … +');
        code += line.replace(/"[^"]*"/g, '""') + '\n';
    }
    if (/(^|\s)_(?=\s|]|$)/m.test(code))
        use('step _');
    if (/(^|\s)=(?=[\s!@]|$)/m.test(code))
        use('step =');
    for (const [word, form] of [
        ['scan', 'scan(i …)'],
        ['euclid', 'euclid(k, n)'],
        ['even', 'even(k, n)'],
        ['sin', 'sin(n)'],
        ['saw', 'sin(n)'],
        ['tri', 'sin(n)'],
        ['square', 'sin(n)'],
        ['white', 'white(n)'],
        ['pink', 'white(n)'],
        ['brown', 'white(n)'],
        ['meter', 'meter("sig")'],
        ['spell', 'spell("text", &table, "names")'],
        ['scale', 'scale(name)'],
        ['fifths', 'fifths()'],
        ['up', 'up(n)'],
        ['down', 'up(n)'],
        ['updown', 'up(n)'],
        ['played', 'up(n)'],
        ['pick', 'up(n)'],
        ['figure', 'figure(kind, n)'],
    ])
        if (new RegExp(`\\b${word}\\(`).test(code))
            use(`generator ${form}`);
    if (TEMPO_MARKINGS.test(code))
        use('free free(marking)');
    if (parsed.takes?.length)
        use('line &x from id(name=…) …');
    if (hasThrough(source))
        use('line … through id(cell=…)');
    const compiled = compileSource(source, undefined, options);
    const all = options.resolve ? new Map(parse(expand(source, options.resolve)).cells.map((d) => [d.name, d])) : decls;
    const grooves = voiceGrooves(all);
    const ctx = context(parsed, DEFAULT_ENV);
    const seen = { decls, rateOf: ctx.rateOf };
    const ref = (r) => {
        use('reference &name');
        if (r.slot)
            use('reference &name[slot]');
        if (r.digit)
            use(r.digit === 'step' || r.digit === 'hit' ? 'reference &name.step' : 'reference &name.beat');
        if (r.pick?.kind === 'at')
            use('reference &name[i]');
        if (r.pick?.kind === 'slice')
            use('reference &name[a:b]');
        if (r.shift)
            use('reference &name[<<n]');
        if (r.transpose)
            use('reference &name^$n');
        if (r.values?.add)
            use('reference &name^n');
        if (r.values && r.values.mul < 0)
            use('reference inverse(&name)');
        if (r.voicing)
            use('reference invert(&name, n)');
    };
    const isMix = (name) => {
        const b = decls.get(name)?.braid;
        return b?.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'mix';
    };
    const sortOf = (name) => {
        const d = decls.get(name);
        const rule = d ? SORT_RULES.find((r) => r.holds(d, seen)) : undefined;
        if (rule)
            use(formKey({ section: 'sort', form: rule.sort, means: rule.is }));
    };
    const expr = (e) => {
        if (e.k === 'ref') {
            ref(e.ref);
            sortOf(e.ref.name);
        }
        else if (e.k === 'num')
            use('mix n');
        else if (e.k === 'prod') {
            use('mix p * s');
            for (const f of e.factors) {
                if (f.k === 'sum' || f.k === 'prod')
                    use('mix ( … )');
                expr(f);
            }
        }
        else if (e.k === 'cmp') {
            use('mix (a >= b)');
            expr(e.a);
            expr(e.b);
        }
        else {
            use('mix a + b');
            for (const it of e.items) {
                if (it.e.k === 'sum')
                    use('mix ( … )');
                expr(it.e);
            }
        }
    };
    const token = (t, groove, card) => {
        if (t.repeat > 1)
            use('modifier x!n');
        if (t.subdivide > 1)
            use('modifier x*n');
        if (t.elongate !== 1)
            use('modifier x@n');
        if (t.chance !== undefined)
            use('modifier x?');
        if (t.level !== undefined)
            use('modifier &x:0:gain');
        const a = t.atom;
        if (a.kind === 'note') {
            use('step n');
            if (a.alter)
                use('step n#');
            if (/^-?[0-9.]+\/[0-9]/.test(textOf(t.span)))
                use('step n/d');
        }
        else if (a.kind === 'rest')
            use('step ~');
        else if (a.kind === 'chord') {
            use('step [a, b, c]');
            if (a.alters.some(Boolean))
                use('step n#');
        }
        else if (a.kind === 'choice') {
            use('step [a|b|c]');
            if (a.alters.some(Boolean))
                use('step n#');
        }
        else if (a.kind === 'seq') {
            if (a.mode === 'alt')
                use('step <a b c>');
            else if (a.mode === 'choose')
                use('step [a|b|c]');
            else if (!a.bare)
                use('step [a b c]');
            if (a.slow !== undefined)
                use('modifier x/n');
            if (a.euclid)
                use('modifier x(k,n,r)');
            for (const l of a.layers)
                for (const x of l)
                    token(x, groove, card);
        }
        else if (a.kind === 'ref' && card) {
            ref(a);
            if (!isMix(a.name))
                sortOf(a.name);
        }
        else if (a.kind === 'ref') {
            if (groove && Object.keys(all.get(a.name)?.params ?? {}).length)
                use('step &voice (stepped)');
            else
                use('step &x');
            ref(a);
        }
        else if (groove) {
            use('step &voice (stepped)');
            for (const e of a.exprs)
                if (e.k === 'ref')
                    ref(e.ref);
        }
        else {
            use('mix [a, b, …]');
            for (const e of a.exprs)
                expr(e);
        }
    };
    for (const d of parsed.cells) {
        const c = compiled.cells.get(d.name);
        use('line &name …');
        if (c?.note)
            use('line &name label="…"');
        if (d.off)
            use('line off');
        if (d.oneshot)
            use('parameter oneshot');
        if (d.drumNote !== undefined)
            use('parameter note');
        if ([...(compiled.sections?.values() ?? [])].includes(d.name))
            use('line &sections step=&bar &a &b');
        if (d.lambda)
            use('reference &( … )');
        if (d.over) {
            use('attribute over');
            ref(d.over);
        }
        if (d.step)
            use(d.step.whole ? 'attribute loop' : 'attribute step');
        if (d.base) {
            use('attribute base');
            ref(d.base);
        }
        for (const [k, v] of [
            ['shift', d.shift],
            ['stride', d.stride],
            ['map', d.map],
            ['show', d.show],
            ['label', d.label],
            ['env', d.env],
            ['pitch', d.pitch ?? d.paramCells?.pitch],
            ['size', d.size],
            ['laps', d.laps],
            ['helix', d.helix],
            ['chance', d.chance],
            ['seed', d.seed],
            ['tags', d.tags],
            ['about', d.about],
            ['style', d.style],
        ])
            if (v !== null && v !== undefined)
                use(`attribute ${k}`);
        if (d.env)
            ref(d.env);
        if (d.pitch)
            ref(d.pitch);
        for (const r of d.about ?? [])
            ref(r);
        const gate = typeof d.params.play === 'string' && d.braid.kind === 'list' && d.braid.tokens.length > 0;
        if (gate) {
            use('gate play=&x');
            if (d.paramCells?.level)
                use('gate level=&a*&b*n');
            else if (typeof d.params.level === 'number')
                use('parameter level');
            if (d.braid.kind === 'list' && d.braid.tokens.some((t) => t.atom.kind === 'mix'))
                use('gate [&a, &b]');
        }
        for (const k of [...Object.keys(d.params), ...Object.keys(d.paramCells ?? {}), ...Object.keys(d.paramClocks ?? {})])
            if (k !== 'pitch' && !(gate && (k === 'play' || k === 'level')))
                use(`parameter ${k === 'play' && d.readHead ? 'read' : (PARAMS[k]?.family ?? k)}`);
        if (d.bend)
            (use('parameter bend'), ref(d.bend.table));
        for (const pc of Object.values(d.paramCells ?? {}))
            for (const r of pc.factors)
                ref(r);
        for (const st of Object.values(d.paramClocks ?? {}))
            if (st.kind === 'driven')
                ref(st.driver);
        const st = d.step;
        if (st?.restart)
            use('rate step=x%n');
        if (st?.kind === 'rate') {
            use(st.free ? 'rate step=free(r, lo..hi)' : 'rate step=r');
            const unit = st.free ? st.free.unit : UNIT_AFTER.exec(textOf(st.span))?.[1];
            if (unit)
                use(`rate n${unit}`);
        }
        else if (st?.kind === 'env')
            use('rate loop=NAME');
        else if (st?.kind === 'driven') {
            use(st.cycle ? 'rate step=cycle(&x)' : 'rate step=&x');
            if (st.chain.length)
                use('rate step=&x*n');
            ref(st.driver);
        }
        else if (st?.kind === 'tap') {
            use(st.tap.kind === 'pulse' || st.tap.kind === 'beat' ? 'rate step=pulse' : 'rate step=16n');
            if (st.meter)
                (use('rate step=&m:16n'), ref(st.meter));
        }
        if (d.edge)
            use('line edge');
        if (d.gaps)
            use('line gaps');
        if (d.tie !== undefined)
            use('line tie');
        if (d.lead)
            use('line lead');
        if (d.each)
            use('line each');
        if (d.hold)
            use('line hold');
        if (d.mirror)
            use('line mirror');
        const m = d.map;
        if (m?.kind === 'table') {
            use('map map=&table');
            ref(m.table);
        }
        else if (m?.kind === 'edo')
            use(/^ed\(/.test(textOf(m.span)) ? 'map map=ed(r)' : 'map map=edo');
        else if (m?.kind === 'midi')
            use(m.channel === null ? 'map map=midi' : 'map map=midi(c)');
        else if (m?.kind === 'lin' && textOf(m.span) === 'ramp')
            use('line ramp');
        else if (m?.kind === 'style' && d.sum)
            use('map map=style [&x + &(map=style …)] ± r');
        else if (m)
            use(`map map=${m.kind === 'adsr' ? 'adsr a d s r' : m.kind}`);
        for (const f of d.frees ?? []) {
            if (f.label !== undefined)
                use('free free(…, label="name")');
            if (f.key === 'braid')
                use('free free(0 2 4 ~ …)');
            else if (f.labels)
                use('free free(v, lo..hi, "names")');
            else if (f.text !== undefined)
                use('free free("text")');
            else if (f.key === 'gain')
                use('mix free(v, lo..hi)');
            else if (/,\s*unit=/.test(textOf(f.span)))
                use('free free(v, lo..hi, unit=bpm)');
            else if (!TEMPO_MARKINGS.test(textOf(f.span)))
                use('free free(v, lo..hi)');
            if (f.key === 'step' || f.key === 'loop') {
                use('rate step=free(r, lo..hi)');
                if (f.unit)
                    use(`rate n${f.unit}`);
            }
        }
        const groove = !!grooves?.cells.has(d.name);
        if (d.braid.kind === 'list')
            for (const t of d.braid.tokens)
                token(t, groove, d.map?.kind === 'sample' || d.map?.kind === 'midi');
    }
    return used;
}
