/**
 * The tutorial in tiers (#170): each piece of it (a file with `tags: [tutorial]` and `tier: n`) belongs
 * to a tier, and uses only what its tier and the tiers before it introduce. A tier is a set of the
 * forms of docs/language/reference.md, and every form is some tier's: together the tiers cover the
 * language, each form once, and the pieces of a tier together show all of its forms. `formsUsed`
 * reads which forms a piece uses from what it parses to; the tiers' test (ladder.test.ts) checks it.
 */
import type { Atom, Expr, Ref, Span, Token } from './ast';
import { compileSource } from './compile';
import { voiceGrooves } from './compiler/declare';
import { context } from './compiler/context';
import { SORT_RULES } from './compiler/sorts';
import { hasThrough } from './through';
import { parse } from './parser';
import { stripComment } from './parser/scanner';
import { DEFAULT_ENV, type CompileOptions } from './program';
import { expand } from './use';
import { CORE, PARAMS } from './attributes';

/** Forms named before they are built (an attribute's `stub`, restart=: decision 032): in the reference, on no tier until they are. */
export const STUBS: ReadonlySet<string> = new Set([
  ...Object.keys(CORE)
    .filter((k) => CORE[k].stub)
    .map((k) => `attribute ${k}`),
  ...Object.keys(PARAMS)
    .filter((k) => PARAMS[k].stub)
    .map((k) => `parameter ${k}`),
]);

/**
 * Forms read and played but on no tier yet (#337: Strudel's `<a b>`, `x/n`, `x(k,n,r)`): a tier's pieces must show its
 * forms, and no tutorial piece can show these without changing the notes it plays. They go on a tier (4, rhythm, or 5,
 * development) with the piece that shows them. `legato=` (#94, a line's articulation) waits for a piece of its own
 * on tier 4. `tags=`, a cell's clusters, lost its tier-1 pieces when the card's tags moved into the file's frontmatter
 * (decision 047): it goes on a tier with a piece whose cells it clusters.
 */
export const PENDING: ReadonlySet<string> = new Set([
  // (a comparison, #1258: metric_accent's density, a seed fragment's; shown by docs/language/mix.md, a tutorial piece
  // that writes one of its own goes on tier 4 with it)
  'mix (a >= b)',
  // (a processor's forms, #1221 and #1222: a chord on the note held and latch as a choice, shown by docs/language/processors.md;
  // a tutorial piece over a harmony that shows them goes on tier 3 with them)
  'attribute on',
  // (the Scale lock's snap=, #1246: shown by docs/language/processors.md, a tutorial piece over a harmony goes on tier 3 with it)
  'attribute snap',
  'line word=n',
  // (a chord's voicings, #1247: shown by docs/language/braid.md and processors.md's Chords, with on= on tier 3's piece over a harmony)
  'reference invert(&name, n)',
  // (how a line goes from one step's chord to the next, #1243 to #1245: shown by processors.md's Chords)
  'line tie',
  'line lead',
  'line lead=lo..hi',
  'line each',
  // (a mix's compressor listening to another, decision 149: shown by docs/language/sound.md; the compressor's piece compresses one bass)
  'parameter compressorkey',
  // (a recording's part and pitch, decision 115, #1054: a tutorial piece can't carry a recording, cells holding none)
  'parameter begin',
  'parameter end',
  'parameter root',
  // (an instrument's range, decision 123: no sound, so no tutorial piece shows it until the ensemble does, #1086)
  'parameter range',
  // (a slider's unit as an argument, the core's spelling, decision 069: toCore writes it, a tutorial piece doesn't, the
  // examples staying in their normal form, the unit written after the number): the core tier teaches it (#850)
  'free free(v, lo..hi, unit=bpm)',
  // (map=lin, the old spelling of ramp, #782's rung 4: read for a release with a warning, then an error)
  'map map=lin',
  // (play= on a read head, the old spelling of read=, #782: read for a release with a warning, then an error; a gate's
  // play= is the gate's form)
  'parameter play',
  // (a meter's rate moved by cells, decision 130, #1102: what a take of a tempo writes; a tutorial piece shows it once
  // one is a take)
  'rate step=lo..hi * &x',
  // (a style as a sum, decision 146, #954: it plays nothing itself, shown by docs/language/style.md and the seed's styles)
  'map map=style [&x + &(map=style …)] ± r',
  // (a control's own label, decision 147, #1282: shown by docs/language/free.md, a tutorial piece that names one of its
  // sliders goes on tier 5 with it)
  'free free(…, label="name")',
]);

/**
 * A form's key, from its reference entry: an attribute or a parameter by its word (`over`, `lpf`);
 * a sort by its sort and what makes it one (`signal: a mix`); anything else by its first spelling
 * (`x!n`, `step=&x`), each after its section (`modifier x!n`).
 */
export function formKey(e: { readonly section: string; readonly form: string; readonly means: string }): string {
  if (e.section === 'attribute' || e.section === 'parameter') return `${e.section} ${e.form.split('=')[0]}`;
  if (e.section === 'sort') return `sort ${e.form}: ${e.means.split(/[(:.]/)[0].trim().toLowerCase()}`;
  return `${e.section} ${e.form.split(' · ')[0]}`;
}

/**
 * The tiers: what each introduces, as forms (formKey). The order is the tutorial's; tier n is TIERS[n − 1], and
 * the numbers are stable (a tier is added at the end, never between). The pieces of a tier (several, in the
 * library's order) together use every form the tier introduces; none uses a form of a later tier. A piece
 * added to a tier for a variation changes no number.
 */
export const TIERS: readonly { readonly name: string; readonly concept: string; readonly forms: readonly string[] }[] = [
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
    concept:
      "a clock: a bar (&bar from bar 120bpm, the library's), its taps (step=4n, step=pulse, step=1m), step=&x, /2 and *2, a tempo marking; a voice: a source and an envelope; filters (low-pass, high-pass, band-pass and their model) and effects, a vibrato",
    forms: [
      // (the part a line plays as, for the default performer: Clock's bass, decision 075)
      'parameter part',
      // a clock
      // the bar taken from the library (#196, the owner: the canonical form is taught where the bar is first met)
      'line &x from id(name=…) …',
      'rate nbpm',
      'rate step=&x',
      'rate step=&x*n',
      'rate step=16n',
      'rate step=free(r, lo..hi)',
      'free free(marking)',
      // a voice
      'attribute env',
      'reference &( … )',
      'map map=adsr a d s r',
      // filters and effects
      'attribute pitch',
      // a value held, not notes: a vibrato on loop= (#1027's (a))
      'line hold',
      'parameter lpf',
      'parameter lpq',
      'parameter hpf',
      // a band-pass: its centre, its Q and its filters' model (decision 074)
      'parameter bpf',
      'parameter bpq',
      'parameter ftype',
      'parameter hpq',
      // filters that follow the note, and an equalizer (decision 156)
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
    concept:
      'tables: over=, scale() and a scan of steps, shift=; a key on its tonic, the library key (&key from diatonic(mode=minor) &tonic, #699); show= and size=; motifs: splicing, reuse, degrees (^n); chords and a progression: accidentals, a sum of pitches',
    forms: [
      // tables
      'attribute over',
      'attribute shift',
      'attribute show',
      'attribute size',
      'generator scale(name)',
      // (a scan of steps, scan(2 2 1 2 2 2 1): a scale's, as a bar's beats are one, #459)
      'generator scan(i …)',
      // motifs
      'step &x',
      'reference &name^n',
      // chords
      'step [a, b, c]',
      'step n#',
      'mix a + b',
      'mix ( … )',
      // (an arpeggio over the chord in force, and its rests, decision 120: arpeggio's &arp)
      'generator up(n)',
      // (a figure chosen by its kind as an argument, #1219: arpeggio's &pulse)
      'generator figure(kind, n)',
      'line gaps',
    ],
  },
  {
    name: 'Rhythm and feel',
    concept:
      'meter and feel: a bent bar, gates; drums: a groove of voices, ratchets, a subsequence, euclid, a kit; swing: swing= on a meter, a share of each pair at a level, a slider from straight to hard; a bent bar: bend= gives the eighths of a meter the lengths of a table; Strudel spelling: <a b c>, x/n, x(k,n,r), legato=',
    forms: [
      // meter and feel
      'map map=amp',
      'sort volume: map=amp, map=db or map=adsr',
      // drums
      'step &voice (stepped)',
      'modifier x*n',
      'step [a b c]',
      'generator euclid(k, n)',
      'sort signal: a pattern read through a kit',
      'parameter oneshot',
      // a drum's MIDI note, its name only a name (decision 075)
      'parameter note',
      'modifier &x:0:gain',
      // taps by pulse, of a named meter (decision 040)
      'rate step=pulse',
      'rate step=&m:16n',
      // a scan's note value
      'parameter pulse',
      // swing, its share a slider (#646: the swing showcase leans from straight to hard)
      'parameter swing',
      'free free(v, lo..hi)',
      // a bar bent by a table: its eighths take the table's lengths, the bar as long as before (decision 080)
      'parameter bend',
      // Strudel's spelling (decision 027): an alternation, a slow group, a euclid on a step, a note's length as a share
      'step <a b c>',
      'modifier x/n',
      'modifier x(k,n,r)',
      'parameter legato',
      'generator meter("sig")',
      // digits (decision 111): where the piece is, a meter's beat and pulse, a line's entry, each a held cell
      'reference &name.beat',
      'reference &name.step',
    ],
  },
  {
    name: 'Development',
    concept:
      'canon: a theme shifted; mirrors: retrograde, slices, picks, transposing, inverse(); variations: a copy changed where it says (base=, =); chance and choice; turning tables: stride=, cycle(&x), where they come round (%n), the circle of fifths, even(k, n), the generator under them; arrangement: sections stepped by the bar, a selector, laps=, off',
    forms: [
      // (a drum line's role, for the default performer: the arrangement's kick, decision 075)
      'parameter role',
      // a kit's balance: a voice's own gain
      'parameter gain',
      // canon
      'reference &name[<<n]',
      // mirrors
      'reference &name[i]',
      'reference &name[a:b]',
      'reference &name^$n',
      'reference inverse(&name)',
      // (a line there and back, #1030: Mirrors' &arch)
      'line mirror',
      // variations: a copy, changed where it says
      'attribute base',
      'step =',
      // chance
      'modifier x?',
      'step [a|b|c]',
      'attribute chance',
      'attribute seed',
      // turning tables
      'attribute stride',
      'rate step=cycle(&x)',
      // where a clock comes round, and a turning table's turns with it (decision 113)
      'rate step=x%n',
      'generator fifths()',
      // the one generator under the scales and the rhythms (decision 072), a table of even places
      'generator even(k, n)',
      // arrangement
      'line &sections step=&bar &a &b',
      'attribute laps',
      'line off',
      'line … +',
    ],
  },
  {
    name: 'Sound and tuning',
    concept:
      'stereo: pan=; waveforms from braids: audio rates, sin(), ramps, tables, an instrument; moving parameters: a filter that opens, a fade in decibels; tuning: grids; free(): sliders and named choices; a style the voices read; a level a cell names, a number or a sum',
    forms: [
      // stereo
      'parameter pan',
      // how a voice plays its notes
      'parameter glide',
      // waveforms
      'sort wave: a braid turning at an audio rate',
      'generator sin(n)',
      'generator white(n)',
      'line ramp',
      // (a ramp that holds its last value to its lap's end, where a ramp comes round, #1030: waveforms' &pluck, one shape a note)
      'line edge',
      // (a helix, decision 113: each lap a span higher; waveforms' &saw, ramped on a helix of 12)
      'attribute helix',
      'sort plain: ramp',
      'map map=&table',
      'rate nhz',
      'rate nk',
      'sort signal: a mix',
      // moving parameters
      'map map=db',
      // tuning
      'map map=edo',
      'map map=ed(r)',
      'map map=ratios',
      'step n/d',
      // free
      'free free(v, lo..hi, "names")',
      'mix free(v, lo..hi)',
      // style: a point the voices read (#621, #572)
      'map map=style',
      'attribute style',
      'reference &name[slot]',
      // a number a cell holds, and a sum of values, read as a level (decisions 088, 079; #856)
      'sort plain: a cell that is one number and nothing else',
      'sort plain: a sum of values',
    ],
  },
  {
    name: 'Physics',
    concept: 'FM; a motor; a belt; a resonator; resonators that answer: coupled, excited; a scope',
    forms: [
      // FM
      'parameter fm',
      'parameter ratio',
      'parameter index',
      // a motor
      'parameter motor',
      'parameter mass',
      'parameter friction',
      'parameter wind',
      // a belt
      'parameter belt',
      'parameter damping',
      'parameter slip',
      // a resonator
      'parameter body',
      'parameter ring',
      'parameter hard',
      'parameter board',
      'parameter coupling',
      // resonators that answer
      'parameter couple',
      'parameter excite',
      // a scope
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
      // a tape
      'parameter write',
      'parameter length',
      'parameter erase',
      'parameter read',
      'parameter at',
      'parameter wow',
      'parameter varispeed',
      // a sound tape
      'sort signal: a read head of a sound tape',
      'parameter tone',
      'parameter drive',
      'parameter hiss',
      'parameter print',
      'parameter printgap',
      'parameter dropout',
      'parameter wander',
      'parameter wanderhz',
      // a voice through processors (decisions 148 and 150)
      'line … through id(cell=…)',
      // text
      'generator spell("text", &table, "names")',
      'free free("text")',
      // clock time
      'rate nmin',
      'rate nh',
      'rate nd',
      'rate nwk',
      'parameter anchor',
    ],
  },
  {
    name: 'Gates, performing and MIDI',
    concept:
      'a gate: a product with a name (notes with their levels named too), how far its performer plays from what is written, and a role, the gates that play it; a braid left to the performer, recorded from the keys; a MIDI card, its entries channels',
    forms: [
      // a gate (decision 023): play= with a braid, its level a product, its voices a chord
      'gate play=&x',
      'gate level=&a*&b*n',
      'parameter level',
      'gate [&a, &b]',
      // notes with their levels, named (decision 087)
      'sort pitch: a product with no sound in it and a pitch',
      // how far a gate's performer plays from what is written (decision 063 §2): a host's performer reads them
      'parameter licence',
      'parameter accents',
      // a role: the gates that play it (decision 061)
      'map map=role',
      // a braid left to the performer
      'free free(0 2 4 ~ …)',
      // MIDI out
      'map map=midi',
      'map map=midi(c)',
      // what a voice says to the device (decision 125): its patch, and its knobs
      'parameter program',
      'parameter bank',
      'parameter ccN',
    ],
  },
];

const TEMPO_MARKINGS = /free\(\s*(largo|larghetto|adagio|andante|moderato|allegro|vivace|presto)\s*[,)]/;
const UNIT_AFTER = /^-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(bpm|hz|min|wk|h|d|k)\b/;

/** Every form a piece uses (formKey), read from its text as parsed and as compiled, its `from` lines through `options.resolve`. */
export function formsUsed(source: string, options: CompileOptions = {}): Set<string> {
  const used = new Set<string>();
  const use = (k: string) => used.add(k);
  const parsed = parse(source);
  const decls = new Map(parsed.cells.map((d) => [d.name, d]));
  const lines = source.split('\n');
  const textOf = (sp: Span) => (lines[sp.line - 1] ?? '').slice(sp.col - 1, sp.col - 1 + sp.len);

  // lines: comments, a line continued, generators and tempo markings (read from the text, quotes left out)
  let code = '';
  for (const raw of lines) {
    const line = stripComment(raw);
    if (line !== raw) use('line # …');
    if (/[+*,[]\s*$/.test(line)) use('line … +');
    code += line.replace(/"[^"]*"/g, '""') + '\n';
  }
  // (_, a step held one longer, and =, a step kept from the base: both gone once parsed, so read from the text)
  if (/(^|\s)_(?=\s|]|$)/m.test(code)) use('step _');
  if (/(^|\s)=(?=[\s!@]|$)/m.test(code)) use('step =');
  for (const [word, form] of [
    ['scan', 'scan(i …)'],
    ['euclid', 'euclid(k, n)'],
    ['even', 'even(k, n)'],
    ['sin', 'sin(n)'],
    // (the waveforms are one form: saw(n), tri(n), square(n) beside sin(n))
    ['saw', 'sin(n)'],
    ['tri', 'sin(n)'],
    ['square', 'sin(n)'],
    // (the noises are one form: pink(n), brown(n, step) beside white(n), decision 109)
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
    if (new RegExp(`\\b${word}\\(`).test(code)) use(`generator ${form}`);
  if (TEMPO_MARKINGS.test(code)) use('free free(marking)');
  // (a fragment taken from the library, decision 059: read through the host's resolver, as the compile reads it)
  if (parsed.takes?.length) use('line &x from id(name=…) …');
  if (hasThrough(source)) use('line … through id(cell=…)');

  const compiled = compileSource(source, undefined, options);
  // (a voice a used fragment gives is a voice all the same: the grooves and the voices are read in the expansion)
  const all = options.resolve ? new Map(parse(expand(source, options.resolve)).cells.map((d) => [d.name, d])) : decls;
  const grooves = voiceGrooves(all);
  const ctx = context(parsed, DEFAULT_ENV);
  const seen = { decls, rateOf: ctx.rateOf };

  const ref = (r: Pick<Ref, 'pick' | 'shift' | 'transpose' | 'slot' | 'digit'> & Pick<Extract<Atom, { kind: 'ref' }>, 'values' | 'voicing'>) => {
    use('reference &name');
    if (r.slot) use('reference &name[slot]');
    if (r.digit) use(r.digit === 'step' || r.digit === 'hit' ? 'reference &name.step' : 'reference &name.beat');
    if (r.pick?.kind === 'at') use('reference &name[i]');
    if (r.pick?.kind === 'slice') use('reference &name[a:b]');
    if (r.shift) use('reference &name[<<n]');
    if (r.transpose) use('reference &name^$n');
    if (r.values?.add) use('reference &name^n');
    if (r.values && r.values.mul < 0) use('reference inverse(&name)');
    if (r.voicing) use('reference invert(&name, n)');
  };
  const isMix = (name: string) => {
    const b = decls.get(name)?.braid;
    return b?.kind === 'list' && b.tokens.length === 1 && b.tokens[0].atom.kind === 'mix';
  };
  // what a cell is in a mix: a sort for each cell a mix names
  const sortOf = (name: string) => {
    const d = decls.get(name);
    const rule = d ? SORT_RULES.find((r) => r.holds(d, seen)) : undefined;
    if (rule) use(formKey({ section: 'sort', form: rule.sort, means: rule.is }));
  };
  const expr = (e: Expr): void => {
    if (e.k === 'ref') {
      ref(e.ref);
      sortOf(e.ref.name);
    } else if (e.k === 'num') use('mix n');
    else if (e.k === 'prod') {
      use('mix p * s');
      for (const f of e.factors) {
        if (f.k === 'sum' || f.k === 'prod') use('mix ( … )');
        expr(f);
      }
    } else if (e.k === 'cmp') {
      use('mix (a >= b)');
      expr(e.a);
      expr(e.b);
    } else {
      use('mix a + b');
      for (const it of e.items) {
        if (it.e.k === 'sum') use('mix ( … )');
        expr(it.e);
      }
    }
  };
  const token = (t: Token, groove: boolean, card: boolean) => {
    if (t.repeat > 1) use('modifier x!n');
    if (t.subdivide > 1) use('modifier x*n');
    if (t.elongate !== 1) use('modifier x@n');
    if (t.chance !== undefined) use('modifier x?');
    if (t.level !== undefined) use('modifier &x:0:gain');
    const a = t.atom;
    if (a.kind === 'note') {
      use('step n');
      if (a.alter) use('step n#');
      if (/^-?[0-9.]+\/[0-9]/.test(textOf(t.span))) use('step n/d');
    } else if (a.kind === 'rest') use('step ~');
    else if (a.kind === 'chord') {
      use('step [a, b, c]');
      if (a.alters.some(Boolean)) use('step n#');
    } else if (a.kind === 'choice') {
      use('step [a|b|c]');
      if (a.alters.some(Boolean)) use('step n#');
    } else if (a.kind === 'seq') {
      // (a modifier's step written bare, &bd(3,8), [0]/2's [0] aside: brackets of its own)
      if (a.mode === 'alt') use('step <a b c>');
      else if (a.mode === 'choose') use('step [a|b|c]');
      else if (!a.bare) use('step [a b c]');
      if (a.slow !== undefined) use('modifier x/n');
      if (a.euclid) use('modifier x(k,n,r)');
      for (const l of a.layers) for (const x of l) token(x, groove, card);
    } else if (a.kind === 'ref' && card) {
      // (a sound card's or a MIDI card's entries are its channels: a mix there is a channel, not an instrument)
      ref(a);
      if (!isMix(a.name)) sortOf(a.name);
    } else if (a.kind === 'ref') {
      if (groove && Object.keys(all.get(a.name)?.params ?? {}).length) use('step &voice (stepped)');
      else use('step &x');
      ref(a);
    } else if (groove) {
      use('step &voice (stepped)');
      for (const e of a.exprs) if (e.k === 'ref') ref(e.ref);
    } else {
      use('mix [a, b, …]');
      for (const e of a.exprs) expr(e);
    }
  };

  for (const d of parsed.cells) {
    const c = compiled.cells.get(d.name);
    use('line &name …');
    if (c?.note) use('line &name label="…"');
    if (d.off) use('line off');
    if (d.oneshot) use('parameter oneshot');
    if (d.drumNote !== undefined) use('parameter note');
    // (a stepped table of names that declares sections: decision 016)
    if ([...(compiled.sections?.values() ?? [])].includes(d.name)) use('line &sections step=&bar &a &b');
    if (d.lambda) use('reference &( … )');
    // attributes
    if (d.over) {
      use('attribute over');
      ref(d.over);
    }
    if (d.step) use(d.step.whole ? 'attribute loop' : 'attribute step');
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
    ] as const)
      if (v !== null && v !== undefined) use(`attribute ${k}`);
    if (d.env) ref(d.env);
    if (d.pitch) ref(d.pitch);
    for (const r of d.about ?? []) ref(r);
    // parameters
    // (a gate, play= with a braid: its own forms, not a read head's play=)
    const gate = typeof d.params.play === 'string' && d.braid.kind === 'list' && d.braid.tokens.length > 0;
    if (gate) {
      use('gate play=&x');
      if (d.paramCells?.level) use('gate level=&a*&b*n');
      // (a gain alone, level=.5: the parameter)
      else if (typeof d.params.level === 'number') use('parameter level');
      if (d.braid.kind === 'list' && d.braid.tokens.some((t) => t.atom.kind === 'mix')) use('gate [&a, &b]');
    }
    for (const k of [...Object.keys(d.params), ...Object.keys(d.paramCells ?? {}), ...Object.keys(d.paramClocks ?? {})])
      if (k !== 'pitch' && !(gate && (k === 'play' || k === 'level'))) use(`parameter ${k === 'play' && d.readHead ? 'read' : (PARAMS[k]?.family ?? k)}`);
    // (a meter's bend= is a parameter of its own, decision 080: its table is a cell the meter reads)
    if (d.bend) (use('parameter bend'), ref(d.bend.table));
    for (const pc of Object.values(d.paramCells ?? {})) for (const r of pc.factors) ref(r);
    for (const st of Object.values(d.paramClocks ?? {})) if (st.kind === 'driven') ref(st.driver);
    // step= and loop=
    const st = d.step;
    if (st?.restart) use('rate step=x%n');
    if (st?.kind === 'rate') {
      use(st.free ? 'rate step=free(r, lo..hi)' : 'rate step=r');
      const unit = st.free ? st.free.unit : UNIT_AFTER.exec(textOf(st.span))?.[1];
      if (unit) use(`rate n${unit}`);
    } else if (st?.kind === 'env') use('rate loop=NAME');
    else if (st?.kind === 'driven') {
      use(st.cycle ? 'rate step=cycle(&x)' : 'rate step=&x');
      if (st.chain.length) use('rate step=&x*n');
      ref(st.driver);
    } // a tap (decision 040): by pulse or beat, by note value, of a named meter
    else if (st?.kind === 'tap') {
      use(st.tap.kind === 'pulse' || st.tap.kind === 'beat' ? 'rate step=pulse' : 'rate step=16n');
      if (st.meter) (use('rate step=&m:16n'), ref(st.meter));
    }
    // (a ramp round its lap, #931)
    if (d.edge) use('line edge');
    if (d.gaps) use('line gaps');
    if (d.tie !== undefined) use('line tie');
    if (d.lead) use('line lead');
    if (d.each) use('line each');
    if (d.hold) use('line hold');
    if (d.mirror) use('line mirror');
    // map=
    const m = d.map;
    if (m?.kind === 'table') {
      use('map map=&table');
      ref(m.table);
    } else if (m?.kind === 'edo') use(/^ed\(/.test(textOf(m.span)) ? 'map map=ed(r)' : 'map map=edo');
    else if (m?.kind === 'midi') use(m.channel === null ? 'map map=midi' : 'map map=midi(c)');
    // (a ramp, map=lin's meaning, written ramp: #782's rung 4)
    else if (m?.kind === 'lin' && textOf(m.span) === 'ramp') use('line ramp');
    else if (m?.kind === 'style' && d.sum) use('map map=style [&x + &(map=style …)] ± r');
    else if (m) use(`map map=${m.kind === 'adsr' ? 'adsr a d s r' : m.kind}`);
    // free(…)
    for (const f of d.frees ?? []) {
      if (f.label !== undefined) use('free free(…, label="name")');
      if (f.key === 'braid') use('free free(0 2 4 ~ …)');
      else if (f.labels) use('free free(v, lo..hi, "names")');
      else if (f.text !== undefined) use('free free("text")');
      else if (f.key === 'gain') use('mix free(v, lo..hi)');
      else if (/,\s*unit=/.test(textOf(f.span))) use('free free(v, lo..hi, unit=bpm)');
      else if (!TEMPO_MARKINGS.test(textOf(f.span))) use('free free(v, lo..hi)');
      if (f.key === 'step' || f.key === 'loop') {
        use('rate step=free(r, lo..hi)');
        if (f.unit) use(`rate n${f.unit}`);
      }
    }
    // the braid
    const groove = !!grooves?.cells.has(d.name);
    if (d.braid.kind === 'list') for (const t of d.braid.tokens) token(t, groove, d.map?.kind === 'sample' || d.map?.kind === 'midi');
  }
  return used;
}
