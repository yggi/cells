/**
 * Every attribute a cell's line can carry (`key=value`), in one table: what it
 * means, what it takes, what it acts on and where it is documented. The parser,
 * the compiler, the node editor and the docs test read it from here.
 */

/**
 * What a cell is, as far as an attribute cares. A cell can be several: a meter
 * with a motor is a `clock` and a `motor`.
 */
export type Role =
  | 'voice' // makes sound: has sound parameters, or is the voice of a mix
  | 'clock' // moves at a rate of its own (step=84bpm): a meter
  | 'driven' // moves with another cell (step=&bar)
  | 'motor' // a clock that turns physically (motor=)
  | 'tape' // write=: records
  | 'head' // play=: reads a tape
  | 'resonator' // body=
  | 'scope' // scope=
  | 'law' // law=: computes its notes
  | 'card' // the sound card (map=sample)
  | 'note' // a label and nothing else: an explanation in the graph
  | 'carrier' // a voice with fm=
  | 'modulator' // a voice another's fm= names
  | 'gate' // play= with a braid: a named junction, where notes become sound (#234)
  | 'section' // a section of an arrangement: a name a stepped table of names declares (decision 016)
  | 'performer' // an entry of a band: a gate or a role, a table of performers names (decision 061)
  | 'selector'; // a cell reading a table of sections (over=&sections) or a band: it switches them

export interface Attribute {
  /** What it means, as the node editor shows it. */
  readonly help: string;
  /** The page under docs/language/ that explains it (the docs test checks `key=` is written there). */
  readonly doc: string;
  /** What it takes, beyond its own syntax: `number` (or free()), `word` (a name), `cell` (&x). */
  readonly value: 'number' | 'word' | 'cell' | 'syntax';
  /** The roles it acts on; anywhere else it does nothing (a warning). Absent: any cell. */
  readonly on?: readonly Role[];
  /** How it is written, where that is more than its value (`swing=8n:.67`); absent: from `value`. */
  readonly form?: string;
  /** It makes the cell a voice (a sound parameter). */
  readonly voice?: true;
  /** It can move: lpf=&sweep, lpf=200..3000 * &fenv. A numeric one that doesn't says why (`stillBecause`). */
  readonly moves?: true;
  /** It takes values below 0 (a threshold in dB, a gain that inverts): any other that moves is held at 0. */
  readonly signed?: true;
  /**
   * It is a length, in seconds, and takes any time as one (decision 154): a tap (8n), a clock's step (&bar*2), its lap
   * (cycle(&bar)), a rate (120bpm). `alone`: so is a cell alone, whatever it holds (delaytime=&bar); `counted`: a cell alone
   * is its values, but for one that has none, a rate or a meter.
   */
  readonly clock?: 'alone' | 'counted';
  /** It is a frequency or a rate, in Hz (lpf=1200, wanderhz=.5): its slider over a wide range runs on a log scale. */
  readonly hz?: true;
  /** Not in the reference: one only a built-in plugin-fragment's block writes (`law=`): what says it now. */
  readonly old?: string;
  /** Named before it is built (some of its values warn and play as the default): in the reference, taught on no tier yet. */
  readonly stub?: true;
  /** Sent on MIDI, not heard (decision 125): a voice's program, bank and controllers, which the device reads. */
  readonly midi?: true;
  /** One of a family written with a number (`cc74=`): the reference, the docs and the messages name the family (`ccN`). */
  readonly family?: string;
}

const core = (help: string, doc: string, on?: readonly Role[]): Attribute => ({ help, doc, value: 'syntax', ...(on ? { on } : {}) });
const sound = (help: string, extra: Partial<Attribute> = {}): Attribute => ({ help, doc: 'sound.md', value: 'number', on: ['voice'], voice: true, ...extra });
const physics = (help: string, on: readonly Role[], extra: Partial<Attribute> = {}): Attribute => ({ help, doc: 'physics.md', value: 'number', on, ...extra });

/** The attributes with a syntax of their own (the parser reads each): every cell can carry these. */
export const CORE: Readonly<Record<string, Attribute>> = {
  over: core('the table its numbers read', 'tables.md'),
  on: core('the line whose lowest note in force its degrees count from: the table’s degree nearest it (#1221), a chord on the key held', 'tables.md'),
  snap: core('what its mix plays moved onto the table it reads (#1246): the nearest degree (a tie down), the one below, the one above, or off', 'tables.md'),
  base: core('the cell it is a copy of, changed where it says: its braid step by step over the base’s (= keeps a step), its attributes where it sets none', 'braid.md'),
  step: core('what moves it, step by step', 'time.md'),
  loop: core(
    "what moves it, the whole braid at a time: loop=r is step=r·k on k steps, the same notes (#1027); hold or ramp reads it as a signal. A voice's loop= is its frequency (a voice alone sounds as one held note, &a loop=A4)",
    'time.md',
  ),
  shift: core('how far it is turned', 'tables.md'),
  stride: core('how far each step turns it', 'time.md'),
  map: core('how its values sound', 'sound.md'),
  show: core('how it’s shown: notes, do, scale, pattern … (and everything below it)', 'display.md'),
  label: core('a name to show, in quotes — alone on a cell, a note in the graph', 'display.md'),
  env: core('a voice’s own volume on every note: an envelope', 'sound.md', ['voice']),
  pitch: { ...core('a voice’s own pitch on every note: a vibrato, or a shape in semitones (pitch=0..30 * &(map=adsr 0 .04 0 0): a drop)', 'sound.md', ['voice']), moves: true },
  size: core('how large it’s drawn, against the others: 2 twice, .5 half', 'display.md'),
  helix: core('how much higher each lap plays than the last: a sequence, a glissando under ramp, the saw (decision 113)', 'time.md'),
  laps: core('how many laps it plays, then it ends', 'time.md'),
  chance: core('what a bare x? means here: the probability it is dropped, or free() for a slider', 'cell.md'),
  seed: core("the seed a cell's chance is thrown from, which no edit to the cell moves", 'cell.md'),
  tags: core('on a cell: its clusters in the graph, comma-separated', 'display.md'),
  about: core('on a note: the cells it explains', 'display.md', ['note']),
  style: core(
    'its style: a map=style cell, &(map=style …), or a mix of them by weight; or a range from one to another over its scope (style=&funk..&bossa). On the note &style, the section’s, read by axis (&style[bite])',
    'style.md',
  ),
};

/** Parameters: `key=value`, a number (or free()), a word or a cell — the voice's, and the physical cells'. */
const WRITTEN_PARAMS: Readonly<Record<string, Attribute>> = {
  // sound (dough's names: https://dough.strudel.cc)
  s: sound(
    'sound source: sine tri saw square pulse white pink brown; or a blend of two waves, the share of the second moved by cells: s=tri..square * &style[bite]; or a recording the host hands in, by its hash, a name or a URI: s=sound(sha256:…), s=sound(breakbeat)',
    {
      value: 'word',
    },
  ),
  // a recording's (s=sound(…), decision 115)
  begin: sound('where a recording starts playing, a share of its length (0 its start, .5 halfway; Strudel’s begin); it can move, read at each note’s start', { moves: true }),
  end: sound('where a recording stops playing, a share of its length (1 its end; Strudel’s end); it can move, read at each note’s start', { moves: true }),
  root: sound('the pitch a recording was made at, a note name (C3) in concert pitch or Hz: a note at that pitch plays it as recorded (the voice’s own pitch where none)', {
    value: 'word',
  }),
  lpf: sound('low-pass cutoff, Hz', { moves: true, hz: true }),
  lpq: sound('low-pass resonance', { moves: true }),
  hpf: sound('high-pass cutoff, Hz', { moves: true, hz: true }),
  hpq: sound('high-pass resonance', { moves: true }),
  bpf: sound('band-pass centre, Hz (decision 074)', { moves: true, hz: true }),
  bpq: sound('band-pass Q: the centre over the bandwidth, 1 unless given (decision 074)', { moves: true }),
  // key following (decision 156, #1340)
  lpkey: sound(
    'how far the low-pass follows the note: 0, the default, not at all; 1, its cutoff, written for the voice’s own pitch (its loop=), doubles an octave up and halves an octave down (decision 156)',
  ),
  hpkey: sound('how far the high-pass follows the note, as lpkey= (decision 156)'),
  bpkey: sound('how far the band-pass follows the note, as lpkey= (decision 156)'),
  // a three-band equalizer, after the filters (decision 156, #1231)
  low: sound('an equalizer’s low shelf: what is below lowf= raised or cut by so many dB (0 as it was; an EQ’s ±15)', { moves: true, signed: true }),
  lowf: sound('where the equalizer’s low shelf turns, Hz (200)', { moves: true, hz: true }),
  mid: sound('an equalizer’s peak: what is round midf= raised or cut by so many dB', { moves: true, signed: true }),
  midf: sound('the centre of the equalizer’s peak, Hz (1000)', { moves: true, hz: true }),
  midq: sound('the equalizer’s peak’s Q: its centre over its width (.8)', { moves: true }),
  high: sound('an equalizer’s high shelf: what is above highf= raised or cut by so many dB', { moves: true, signed: true }),
  highf: sound('where the equalizer’s high shelf turns, Hz (4000)', { moves: true, hz: true }),
  ftype: sound(
    "its filters' model (decision 074): 12db (the default, one biquad each), 24db (two in series), ladder (its low-pass a ladder, lpq= its resonance, drive= its drive); or superdough's numbers 0, 2, 1",
    {
      value: 'word',
    },
  ),
  room: sound('reverb send 0–1', { moves: true }),
  delay: sound('delay send 0–1', { moves: true }),
  delaytime: sound(
    'echo time, seconds — or a clock: &bar*2 (an eighth at the tempo) — or a tap: 8n, 4n. A range moved by cells glides as a tape’s head does (delaytime=.1...3 * &k)',
    { clock: 'alone', moves: true },
  ),
  delayfeedback: sound('echo feedback 0–1', { moves: true }),
  glide: {
    help: 'tied notes (each starting as the one before ends) play as one: its envelope once, each next a slide there over this many seconds (dough’s glide; 0 or none: each note its own); it can move, each slide as long as it says where it starts',
    doc: 'sound.md',
    value: 'number',
    on: ['voice'],
    moves: true,
    clock: 'counted',
  },
  oneshot: {
    help: 'on a voice: 1 plays each note’s envelope through (its attack and decay), whatever its step, a drum hit on any grid; 0, the default, as long as its step (decision 068: the bare word oneshot, the old way)',
    doc: 'sound.md',
    value: 'number',
    on: ['voice'],
  },
  note: {
    help: 'on a kit’s member: its MIDI note on the kit’s channel (36 a kick, 38 a snare, General MIDI’s drums: `gm_kit` writes each), a whole number 0–127; its name gives none (decision 075). A member with none takes the next free note from 36',
    doc: 'midi.md',
    value: 'number',
    on: ['voice'],
    form: 'note=n (a whole number 0–127)',
  },
  legato: {
    help: 'on a line: each note sounds its written length (@n, _) times this share, its end swung as its onset is, Strudel’s legato (.5 staccato, 1 as written, 1.5 into the next): a number, free(), or a cell of shares read at each onset (legato=&artic); nothing cuts a note at the bar line',
    doc: 'sound.md',
    value: 'number',
    on: ['clock', 'driven'],
    moves: true,
    form: 'legato=n · legato=free(n, lo..hi) · legato=&x · legato=lo..hi * &a * &b · on a meter, its lines’ default by level: legato=16n:r,4n:r',
  },
  pan: sound(
    'where it sits in stereo: 0 left, .5 centre (as without it), 1 right — the far side fades; it can move, read at each note’s start (pan=&space, pan=0..1 * &lfo); on a line, as legato= is: the place of the notes it plays, after its voice’s own (#739)',
    { moves: true, on: ['voice', 'clock', 'driven'] },
  ),
  distort: sound('distortion: 0 clean, .3 gritty, 1 and more harsh', { moves: true }),
  // dynamics (#1055): superdough's compressor, Web Audio's DynamicsCompressorNode's settings and defaults
  compressor: sound(
    'a compressor: its threshold, dB below full scale at the voice’s level into the mix, or of the sum of the mix that writes it (-24 gentle, -40 hard); it turns the compressor on, after the filters. Or Strudel’s one value, threshold:ratio:knee:attack:release, any left off at their defaults: compressor=-30:6:6:.003:.25',
    { moves: true, signed: true },
  ),
  compressorRatio: sound('the compressor’s ratio: 4 lets a quarter of what passes the threshold through (1 to 20, 12)', { moves: true }),
  compressorKnee: sound('the compressor’s soft knee around the threshold, dB (0 hard to 40, 30)', { moves: true }),
  compressorAttack: sound('how fast the compressor clamps down, seconds (0 to 1, .003)', { moves: true, clock: 'counted' }),
  compressorRelease: sound('how fast the compressor lets go, seconds (0 to 1, .25)', { moves: true, clock: 'counted' }),
  compressorkey: sound(
    'the mix a mix’s or a read head’s compressor listens to instead of its own sound (compressorkey=&kicks): what plays in &kicks pushes this one down, a sidechain; with compressor= (decision 149)',
    { value: 'cell' },
  ),
  crush: sound('bit depth: 16 clean, 8 grainy, 3 and fewer: rubble', { moves: true }),
  // FM
  fm: sound('frequency modulation: the voice that modulates this one (fm=&op); it may have its own fm=', { doc: 'physics.md', value: 'cell' }),
  ratio: sound('as a modulator: its frequency against its carrier’s (1 the same, 3.5 a bell)', { doc: 'physics.md', on: ['modulator'] }),
  index: sound('FM depth: how far the modulator swings the frequency (0 none … 10 bright); it can move', { doc: 'physics.md', on: ['carrier'], moves: true }),
  // resonators (voices too)
  body: sound(
    'a resonator: what its exciters are — fork, bell, bar, plate, box, tine, pipe, wire, spring; its braid lists them (semitones; the twelve by default), a note plucks the nearest',
    { doc: 'physics.md', value: 'word' },
  ),
  ring: sound('a resonator: how long it rings, in seconds; it can move (ring=1..6 * &k), set at a block as it rings', { doc: 'physics.md', moves: true, clock: 'counted' }),
  hard: sound('a resonator: the mallet — 0 felt (dark), 1 steel (bright); it can move, each strike struck as it stands', { doc: 'physics.md', moves: true }),
  board: physics('a resonator: the body its exciters share (box by default, an octave below; none: no board)', ['resonator'], { value: 'word' }),
  couple: physics('a resonator: another it shares a table with (couple=&other) — each sets the other ringing', ['resonator'], { value: 'cell' }),
  coupling: physics('a resonator: how strongly it is coupled (.01 faint, .05 strong)', ['resonator']),
  excite: physics('a resonator: sound that drives it (excite=&mix) — it answers where the sound meets its modes', ['resonator'], { value: 'cell' }),
  // the sound card
  postgain: {
    help: 'on the sound card: its master, a linear gain after everything (Strudel’s postgain: 1 as it is, .5 half, a negative one inverts the phase; free(.8, 0..1) a slider)',
    doc: 'mix.md',
    value: 'number',
    on: ['card'],
  },
  // meters and their physics
  pulse: {
    help: 'on a scan: the note value of its entries (pulse=16n: sixteenths) — its beats then count quarters, and its taps read note values by it',
    doc: 'time.md',
    value: 'word',
    on: ['clock', 'driven'],
  },
  swing: {
    help: 'on a meter: a level of its bar leans, named by note value — of each pair of its eighths (swing=8n:.67), the second comes this far through their beat (.5 straight, .67 triplet swing), its pairs lean, a group of three straight (decision 071); every beat and bar line stays. Bare (swing=.6), on any other line: pairs of its own steps, whatever its meter swings (on a meter, an error that names the level)',
    doc: 'time.md',
    value: 'number',
    on: ['clock', 'driven'],
    form: 'swing=8n:r · swing=8n:r,16n:r · swing=8n:free(r, lo..hi) · swing=r',
  },
  bend: {
    help: 'on a meter: a level’s nodes played at the lengths a table gives, named by note value — bend=4n:&rubato with &rubato 27 23 26 24 plays the beats 27:23:26:24 of the bar (decision 080); finer levels within each, swung as they would be; a table longer than the bar spans as many bars as it takes, a tempo map. A scan(…) with a rate is its sugar',
    doc: 'time.md',
    value: 'cell',
    on: ['clock'],
    form: 'bend=4n:&table',
  },
  motor: physics('on a meter: it turns physically — a motor this strong pulls it to its tempo (from rest)', ['clock']),
  mass: physics('physics: how heavy it turns (inertia); on a cell a meter drives, load', ['clock', 'driven']),
  friction: physics('physics: drag — the meter sags below its tempo, more with more load', ['clock', 'driven']),
  wind: physics('on a meter with a motor: its spring runs down over this many seconds, and it coasts to a stop', ['motor']),
  wow: physics('on a meter with a motor: its speed swings slowly by this fraction (.01: a tape machine’s wow)', ['motor']),
  varispeed: physics('on a clock: its notes’ pitch follows its speed, as tape does (1 fully, 0 not)', ['clock', 'driven']),
  belt: physics('on a driven cell (step=&x): it follows through a belt this stiff (200 taut, 20 slack) — it lags, swings, catches up', ['driven']),
  damping: physics('a belt’s damping: how soon its swinging dies (0 rings on, high creeps)', ['driven']),
  slip: physics('a belt’s grip: past this pull it slips, and the cell falls behind for good', ['driven']),
  // tapes and their heads
  write: physics('a tape: what its write head records (write=&melody); it moves with its step=', ['tape'], { value: 'cell' }),
  length: physics('a tape: how long its loop is, in seconds of tape (or a clock: length=&bar/4, or a tap: length=1m); none, an open reel', ['tape'], { clock: 'alone' }),
  erase: physics('a tape: how much of what was there each pass under the write head wipes (1 all, .3 leaves ghosts)', ['tape']),
  tone: physics('a sound tape: its loss — each pass through the loop darker (Hz: 7000 bright, 1500 worn)', ['tape'], { hz: true }),
  drive: physics(
    "how hard it saturates: a sound tape, each pass (0 clean, .5 warm, 1 crushed); a ladder (ftype=ladder, decision 074), its input pushed by e^drive into its stages, .69 unless given (superdough's); a ladder's can move",
    ['tape', 'voice'],
    { moves: true },
  ),
  hiss: physics('a sound tape: its noise floor (0 none, .02 a cassette)', ['tape']),
  print: physics('a sound tape: print-through — a faint pre-echo before each head (.03 a whisper)', ['tape']),
  printgap: physics('a sound tape: how far before each head the print-through sits (tape-seconds, .6)', ['tape']),
  dropout: physics('a sound tape: brief gaps in the playback, about this many a second', ['tape'], { hz: true }),
  play: physics(
    'a gate: the notes it plays on the voices in its braid (play=&tune); on a read head, the old spelling of read= (it warns, and Migrate rewrites it: #782)',
    ['gate', 'head'],
    { value: 'cell' },
  ),
  read: physics('a read head: the tape it reads (read=&tape), at= tape-seconds after the write head; the twin of a tape’s write=', ['head'], { value: 'cell' }),
  at: physics('a read head: how far after the write head it sits, in seconds of tape (or a clock: at=&bar, or a tap: at=4n)', ['head'], { clock: 'alone' }),
  wander: physics('a read head: how far it wanders either way (tape-seconds) — a flying head', ['head']),
  wanderhz: physics('a read head: how fast it wanders (times a second)', ['head'], { hz: true }),
  // a gate: a named junction (docs/language/mix.md: a gate)
  level: {
    help: 'on a gate: how loud, a product of level cells and a gain (level=&accent*&duck*.4)',
    doc: 'mix.md',
    value: 'number',
    on: ['gate'],
  },
  // a performer's widths (decision 063 §2): how far the default performer plays from what is written
  licence: {
    help: 'on a gate: its performer’s licence, how far it loosens velocity and length, a share of the feel’s (1 as the contract plays; 0 exactly as written); a range moved by cells is read at each note’s start (licence=0..1 * &k)',
    doc: 'mix.md',
    value: 'number',
    on: ['gate'],
    moves: true,
  },
  accents: {
    help: 'on a gate: its performer’s own accents, a share of the feel’s (1 as the contract plays; 0 none); a range moved by cells is read at each note’s start (accents=0..1 * &k)',
    doc: 'mix.md',
    value: 'number',
    on: ['gate'],
    moves: true,
  },
  part: {
    help: 'the part the default performer plays a line as (feel v3, decision 075): on a role cell, its performer’s part (&low map=role part=bass &lowOut), or on a line (&low part=bass …): bass, pad, stab, lead or drums; a name gives none',
    doc: 'mix.md',
    value: 'word',
    form: 'part=bass (bass, pad, stab, lead or drums)',
  },
  range: {
    help: 'on an instrument’s head (decision 123): where it sounds good, its lowest and highest note (range=E1..G3), for a frontend choosing a part’s octave; it changes no sound',
    doc: 'sound.md',
    value: 'word',
    form: 'range=E1..G3 (two note names)',
  },
  role: {
    help: 'a drum line’s role, as the default performer plays it (feel v3, decision 075): kick, backbeat, ghost, hat, pedal, euclid, ostinato, clave or fill (&k role=kick step=16n &bd!4); a name gives none',
    doc: 'mix.md',
    value: 'word',
    form: 'role=kick (kick, backbeat, ghost, hat, pedal, euclid, ostinato, clave or fill)',
  },
  gain: {
    help: 'on a voice: its own gain, dough’s, times every gain it is played at (1 by default, a negative one inverts the phase; a kit member’s balance); not on a gate, whose level is level= (#782); it can move as the note sounds (gain=0..1 * &k)',
    doc: 'sound.md',
    value: 'number',
    on: ['voice'],
    moves: true,
    signed: true,
  },
  // scopes
  scope: {
    help: 'a scope: stack, split, xy (in time) — spectrum, waterfall (in frequency, or value); its braid lists its channels',
    doc: 'display.md',
    value: 'word',
    on: ['scope'],
  },
  fold: { help: 'a spectrum or waterfall: pitches folded by this stride into as many bins (12: by pitch class, the default)', doc: 'display.md', value: 'number', on: ['scope'] },
  bins: {
    help: 'a spectrum or waterfall without a fold: this many bands, low to high (1 a meter, 3 low-mid-high, 20 an equaliser)',
    doc: 'display.md',
    value: 'number',
    on: ['scope'],
  },
  channels: { help: 'a spectrum or waterfall: sum (one, the default) or split (each channel its own)', doc: 'display.md', value: 'word', on: ['scope'] },
  // arranging: what switching a part on does to its time (decision 032)
  restart: {
    help: 'what switching a part on does to its time (on a selector: for all its sections) — restart (from its top, the default), resume (where it stopped), free (its time runs on, only its sound is switched; a performer’s default)',
    doc: 'time.md',
    value: 'word',
    on: ['section', 'performer', 'selector'],
    stub: true,
  },
  // laws: a built-in plugin-fragment's head line carries it (`&cycle law=fiveto12 over=&day`, decision 085): a piece takes the law with `from`
  law: {
    help: 'a law that computes the notes: written by a built-in plugin-fragment’s block (decision 085); a piece takes it with &cycle from five_to_twelve &day',
    doc: 'time.md',
    value: 'word',
    on: ['law'],
    old: 'from five_to_twelve &day',
  },
  anchor: {
    help: 'a clock (a day meter, loop=1d): the time of day it stands at when play starts (hours.minutes — 11.55); play begins where the clock stands',
    doc: 'time.md',
    value: 'number',
    on: ['clock'],
  },
};

/**
 * Strudel's and dough's other names for parameters that mean the same here, in the same units (decision 027,
 * #337): each reads as ours. The text keeps what was written; the parser and everything after it see ours, so an
 * alias and its name on one line are one parameter given twice. Strudel's registerControl lists
 * (`@strudel/core/controls.mjs`) and dough's (`dough.h`); left out, because the meaning or the scale differs:
 * `size` `sz` `roomsize` `rsize` (a reverb's size; size= is how large a cell is drawn), `dist` (Strudel's
 * distort, on another scale than ours), `fm` `fmi` `fmh` (Strudel's FM is a number on the carrier; ours names a
 * cell, its ratio= on the modulator), `vel` `velocity` (a gate's old spelling here), `att` `dec` `sus` `rel` and
 * the filter envelopes (an envelope is a cell). Strudel's `clip` is its `legato`, read as ours with a warning (the parser), for Normalise to rewrite (#94, #28).
 */
export const PARAM_ALIASES: Readonly<Record<string, string>> = {
  sound: 's',
  cutoff: 'lpf',
  ctf: 'lpf',
  lp: 'lpf',
  resonance: 'lpq',
  hcutoff: 'hpf',
  hp: 'hpf',
  hresonance: 'hpq',
  bandf: 'bpf',
  bp: 'bpf',
  bandq: 'bpq',
  verb: 'room',
  reverb: 'room',
  delayt: 'delaytime',
  dt: 'delaytime',
  delayfb: 'delayfeedback',
  dfb: 'delayfeedback',
  clip: 'legato',
};

/** A parameter's own name for a key as written: ours for an alias (cutoff → lpf), the key itself otherwise. */
export const canonicalParam = (key: string): string => PARAM_ALIASES[key] ?? key;

/** Every attribute: the core ones, then the parameters. */
/**
 * What acts on a sound whoever makes it (decision 149): on a voice's notes, on what a mix sums (decision 067) and on what a
 * tape's head reads (decision 116). A tape's wear (tone=, drive=, hiss=) is the medium's, each pass a generation more.
 */
export const PROCESSORS: ReadonlySet<string> = new Set(
  'lpf lpq hpf hpq bpf bpq lpkey hpkey bpkey low lowf mid midf midq high highf ftype drive distort crush compressor compressorRatio compressorKnee compressorAttack compressorRelease compressorkey room delay delaytime delayfeedback pan'.split(
    ' ',
  ),
);

/** A sound tape's wear, which a tape of notes ignores (decision 116): said where written there. */
export const NOTE_TAPE_IGNORES: readonly string[] = ['tone', 'drive', 'hiss', 'print', 'printgap', 'dropout'];

/** The highest controller a voice can send (decision 125): 120 to 127 are MIDI's channel mode messages, not a device's knobs. */
export const LAST_CC = 119;

/**
 * What a MIDI card sends of a voice beside its notes (decision 125, #1042): its program and bank, before the channel's
 * first note, and its controllers, each a share from 0 to 1 sent as 0 to 127, moving as `lpf=` moves.
 */
const MIDI_PARAMS: Readonly<Record<string, Attribute>> = {
  program: {
    help: 'on MIDI: the program (patch) the device recalls on the voice’s channel, 0 to 127, sent before its first note (decision 125)',
    doc: 'midi.md',
    value: 'number',
    on: ['voice'],
    voice: true,
    midi: true,
  },
  bank: {
    help: 'on MIDI: the bank the program is recalled from, 0 to 16383, sent as bank select (controllers 0 and 32) before the program',
    doc: 'midi.md',
    value: 'number',
    on: ['voice'],
    voice: true,
    midi: true,
  },
  ...Object.fromEntries(
    Array.from({ length: LAST_CC + 1 }, (_, n): [string, Attribute] => [
      `cc${n}`,
      {
        help: 'on MIDI: controller N (0 to 119) on the voice’s channel, a share from 0 to 1 sent as 0 to 127; it can move (cc74=&sweep), sent where it changes, at most once a sixteenth (decision 125)',
        doc: 'midi.md',
        value: 'number',
        on: ['voice'],
        voice: true,
        moves: true,
        midi: true,
        family: 'ccN',
      },
    ]),
  ),
};

export const PARAMS: Readonly<Record<string, Attribute>> = Object.fromEntries([
  ...Object.entries(WRITTEN_PARAMS).map(([k, a]): [string, Attribute] => [k, PROCESSORS.has(k) ? { ...a, on: [...(a.on ?? []), 'head' as const] } : a]),
  ...Object.entries(MIDI_PARAMS),
]);

/** Parameters MIDI sends and the sound doesn't read (decision 125): a note's own tracks leave them out. */
export const SENT_PARAMS: ReadonlySet<string> = new Set(Object.keys(MIDI_PARAMS));

/** The parameters as a reader is told them: a family (cc0= … cc119=) once, as its name (`ccN`). */
export const paramNames = (): string[] => [...new Set(Object.entries(PARAMS).map(([k, a]) => a.family ?? k))];

export const ATTRIBUTES: Readonly<Record<string, Attribute>> = { ...CORE, ...PARAMS };

/** Parameters that name a cell (fm=&op, write=&melody …): the parser reads a reference. */
export const CELL_PARAMS: ReadonlySet<string> = new Set(Object.keys(PARAMS).filter((k) => PARAMS[k].value === 'cell'));

/** Parameters that are lengths: they take any time as well as seconds (delaytime=&bar*2, glide=8n). */
export const TIME_PARAMS: ReadonlySet<string> = new Set(Object.keys(PARAMS).filter((k) => PARAMS[k].clock));
/** The lengths a cell alone is the clock of, whatever it holds: delaytime=&bar. On any other length it is its values. */
export const CLOCKED_PARAMS: ReadonlySet<string> = new Set(Object.keys(PARAMS).filter((k) => PARAMS[k].clock === 'alone'));
/** An envelope's slots that are lengths. */
export const TIME_SLOTS: ReadonlySet<string> = new Set(['attack', 'decay', 'release']);

/** Attributes that can move (given by cells): lpf=&sweep, lpf=200..3000 * &fenv, pitch=0..30 * &drop. */
export const MOVING_PARAMS: ReadonlySet<string> = new Set(Object.keys(ATTRIBUTES).filter((k) => ATTRIBUTES[k].moves));
/** Why a number stays as written (decision 151): what is made of it once, by what it acts on; null for one that moves, or isn't a number. */
export function stillBecause(key: string): string | null {
  const a = PARAMS[key];
  if (!a || a.moves || a.value !== 'number') return null;
  const on = (r: Role) => !!a.on?.includes(r);
  if (key === 'lpkey' || key === 'hpkey' || key === 'bpkey') return 'it says how the notes move the cutoff; the cutoff itself moves';
  if (key === 'ratio') return 'a modulator plays no notes of its own to read it at; move its depth, index= on the voice it modulates';
  if (on('card')) return "it is the card's one level; move a mix's gain, [&band * &k]";
  if (on('tape') || on('head')) return 'the tape and its heads are threaded with it; what plays into the tape, or its head’s sound, moves';
  if (on('scope')) return 'it shapes a picture';
  if (on('resonator')) return 'the resonator is built with it; its ring= and hard= move';
  if (on('clock') || on('driven')) return 'the clock’s motion is worked out ahead with it; its rate moves, step=80..120bpm * &k';
  return 'it is a choice made once for the voice';
}
/**
 * The moving parameters a renderer turns live (decision 123): a knob that multiplies one of these is turned without a
 * load. A voice's or an instrument's processors, its place aside; a resonator's ring and mallet (#1185).
 */
export const LIVE_KNOBS: ReadonlySet<string> = new Set([...[...PROCESSORS].filter((k) => k !== 'pan' && MOVING_PARAMS.has(k)), 'ring', 'hard']);

/** Parameters that make a cell a voice; the rest are a physical cell's (motor=, write=, scope= …) and make none. */
export const VOICE_PARAMS: ReadonlySet<string> = new Set(Object.keys(PARAMS).filter((k) => PARAMS[k].voice));

/**
 * The sound parameters that make a cell a voice: all of a voice's but `pan=`, which a line may carry too, as `legato=`
 * (#739): the place of the notes it plays. A cell with pan= alone is no voice.
 */
export const VOICE_MAKERS: ReadonlySet<string> = new Set([...VOICE_PARAMS].filter((k) => k !== 'pan'));

/** A read head: play= (or read=) naming a tape, with no braid of notes, which would make it a gate. */
export const isHeadDecl = (d: { readonly params: Readonly<Record<string, unknown>>; readonly gate?: unknown }): boolean => typeof d.params.play === 'string' && !d.gate;

/**
 * Do a cell's own sound parameters make it a voice? A read head's never do: a head takes a voice's processors
 * (`PROCESSORS`, decision 116) and stays a head.
 */
export const makesVoice = (d: { readonly params: Readonly<Record<string, unknown>>; readonly gate?: unknown } | undefined): boolean =>
  !!d && !isHeadDecl(d) && Object.keys(d.params).some((k) => VOICE_MAKERS.has(k));

/** A line's own parameters, its timing (legato= swing= beat= …), acting on a clocked or driven line and never on a voice; not a motor's. */
export const LINE_PARAMS: ReadonlySet<string> = new Set(
  Object.keys(PARAMS).filter((k) => PARAMS[k].doc !== 'physics.md' && PARAMS[k].on?.every((r) => r === 'clock' || r === 'driven')),
);

/** What a line is played as by the default performer (part= role=, decision 075): a word about the line, which makes it no kit's member and keeps a stack a stack (#708). */
export const PLAYED_AS: ReadonlySet<string> = new Set(['part', 'role']);

/**
 * The attributes no listener hears, and no identity reads (#945, decisions 098, 106): how a cell is drawn (`label=` `show=` `size=`
 * `about=` `tags=`), what it is played as (`part=` `role=`), and an instrument's `range=` (advice to a frontend, decision 123
 * item 2; `instrumentOf` reads it from the text). One list: the core cuts them (`toCore`), a measure of structure
 * counts them free, and a cell's identity (its draws, its fragment's hash) leaves them out.
 */
export const NOT_HEARD: ReadonlySet<string> = new Set(['label', 'show', 'size', 'about', 'tags', 'range', ...PLAYED_AS]);

/**
 * Does a cell's line give it a parameter of a kit's member: any but a line's own (legato= on a part makes it no voice, so
 * a braid splicing it, or a gate playing it moved, &bassline^$-12, is no kit: #282), or what it is played as (part=bass
 * on that line, #708).
 */
export const memberParams = (params: Readonly<Record<string, unknown>>): boolean => Object.keys(params).some((k) => !LINE_PARAMS.has(k) && !PLAYED_AS.has(k));

/** Who an attribute acts on, in words: "a voice", "a tape or a read head". */
export function rolesText(on: readonly Role[]): string {
  const NAMES: Record<Role, string> = {
    voice: 'a voice',
    clock: 'a meter (step= a rate)',
    driven: 'a driven cell (step=&x)',
    motor: 'a meter with a motor=',
    tape: 'a tape (write=)',
    head: 'a read head (play=)',
    resonator: 'a resonator (body=)',
    scope: 'a scope (scope=)',
    law: 'a law (law=)',
    card: 'the sound card (map=sample)',
    note: 'a note (a label= and nothing else)',
    carrier: 'a voice with fm=',
    modulator: 'a voice another’s fm= names',
    gate: 'a gate (play= with a braid)',
    section: 'a section (a name a stepped table of names declares)',
    performer: 'a performer (a gate or a role a band names)',
    selector: 'a selector (over= a table of sections, or a band)',
  };
  const ws = on.map((r) => NAMES[r]);
  return ws.length < 2 ? (ws[0] ?? '') : `${ws.slice(0, -1).join(', ')} or ${ws[ws.length - 1]}`;
}

/** The nearest attribute to a misspelt one (one or two edits away), or null. */
export function nearestAttribute(word: string): string | null {
  let best: string | null = null;
  let bestD = word.length < 5 ? 2 : 3;
  for (const k of Object.keys(ATTRIBUTES)) {
    // (a controller is suggested only for a word that starts as one does)
    if (ATTRIBUTES[k]!.family && !word.startsWith('cc')) continue;
    const d = distance(word, k);
    if (d < bestD) [best, bestD] = [k, d];
  }
  return best;
}

/** Edit distance, with a swap of two neighbours as one edit (stpe → step). */
function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** The filters' models `ftype=` names (decision 074), at superdough's numbers for them: 0 `12db`, 1 `ladder`, 2 `24db`. */
export const FILTER_MODELS = ['12db', 'ladder', '24db'] as const;
export type FilterModel = (typeof FILTER_MODELS)[number];
/** A `ftype=` as written, as its model: a word, or superdough's number for one; null for neither. */
export function filterModel(v: number | string | undefined): FilterModel | null {
  if (v === undefined) return '12db';
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v < FILTER_MODELS.length ? FILTER_MODELS[v]! : null;
  return (FILTER_MODELS as readonly string[]).includes(v) ? (v as FilterModel) : null;
}
