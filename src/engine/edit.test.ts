import { describe, expect, it } from 'vitest';
import {
  setFree,
  setAttr,
  addCell,
  attrsOf,
  declLine,
  declWords,
  deleteCell,
  nameProblem,
  renameCell,
  setBraid,
  offProblem,
  setOff,
  setReading,
  setShift,
  setTiming,
  splitComment,
  splitToken,
  splitWords,
  usersOf,
  attrValue,
} from './edit';
import { compileSource as compileAlone } from './compile';
import { flatten, tapped } from './flatten';
import { codeShifts } from './program';
import { planOf } from './host';
import { windowAt } from './schedule';
import { EXAMPLES } from './examples';
import { resolveSeed } from '../repository/library';
/** As Cell studio compiles an example: its `use` lines read the seed library (#196); a text with none compiles as it would without. */
const compileSource: typeof compileAlone = (text, env, options) => compileAlone(text, env, { resolve: resolveSeed, ...options });

const declLineOf = (s: string, name: string) => splitComment(s.split('\n')[declLine(s, name)]!)[0];

describe('source edits', () => {
  const src = `# a comment &key shift=9
&key shift=0                 # the 12
&scale over=&key scan(2 1 2 2 1 2 2)
&theme over=&scale 0 2 4   // tune
&keys 0`;

  it('finds a declaration by exact name, ignoring comments', () => {
    expect(declLine(src, 'key')).toBe(1);
    expect(declLine(src, 'theme')).toBe(3);
    expect(declLine(src, 'keys')).toBe(4);
    expect(declLine(src, 'nope')).toBe(-1);
  });

  it('sets, replaces and removes shift=, keeping comments in place', () => {
    const a = setShift(src, 'key', 7);
    expect(a.split('\n')[1]).toBe('&key shift=7                 # the 12');
    expect(setShift(a, 'key', 0).split('\n')[1]).toBe('&key                         # the 12');
    expect(setShift(src, 'scale', -2).split('\n')[2]).toBe('&scale shift=-2 over=&key scan(2 1 2 2 1 2 2)');
    expect(setShift(src, 'theme', 3).split('\n')[3]).toBe('&theme shift=3 over=&scale 0 2 4 // tune'); // longer line: comment moves right
    expect(setShift(src, 'keys', 1).split('\n')[1]).toBe('&key shift=0                 # the 12'); // &key untouched
    expect(setShift(src, 'nope', 1)).toBe(src);
  });

  it('leaves a circle whose argument is no turn written there (fifths(free(G))) as it is', () => {
    expect(setShift('&c fifths(free(G))', 'c', 2)).toBe('&c fifths(free(G))');
  });

  it('writes no turn on a section: one step, stepped as its table is, a turn changes nothing', () => {
    const src = '&bar step=1\n&sections step=&bar &keysBar &tuneBar\n&song over=&sections step=&bar/4 0 1\n&keys step=&keysBar 0 2\n&tune step=&tuneBar 4';
    expect(setShift(src, 'keysBar', 1)).toBe(src);
    // (a section's own line of attributes gets none either; one it already has can be taken back)
    const off = src.replace('&song', '&keysBar off\n&song');
    expect(setShift(off, 'keysBar', 1)).toBe(off);
    expect(setShift(off.replace('&keysBar off', '&keysBar off shift=1'), 'keysBar', 0)).toBe(off);
  });

  it('turns a circle of fifths by its own argument: by name if it was written by name (shift= alongside is an error)', () => {
    expect(setShift('&c fifths(G)', 'c', 2)).toBe('&c fifths(D)');
    expect(setShift('&c fifths(G)', 'c', 0)).toBe('&c fifths(C)');
    expect(setShift('&c fifths(1)', 'c', -1)).toBe('&c fifths(-1)');
    expect(setShift('&c fifths(1)', 'c', 0)).toBe('&c fifths()');
    expect(setShift('&c fifths()', 'c', 3)).toBe('&c fifths(3)');
    // (written with shift= beside fifths(): that shift= is turned)
    expect(setShift('&c shift=1 fifths()', 'c', 2)).toBe('&c shift=2 fifths()');
    // and what it writes compiles, turned as asked: [0] is the note it starts on
    for (const [n, first] of [
      [2, 2], // D
      [0, 0], // C
      [5, 11], // B
    ] as const) {
      const r = compileSource(setShift('&c fifths(G)', 'c', n) + '\n&x step=1 &c[0]');
      expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect(flatten(r, 'x', codeShifts(r)).map((e) => tapped(r, e, codeShifts(r)).value)).toEqual([first]);
    }
  });

  it('toggles off without touching anything else', () => {
    const a = setOff(src, 'scale', true);
    expect(a.split('\n')[2]).toBe('&scale off over=&key scan(2 1 2 2 1 2 2)');
    expect(setOff(a, 'scale', true)).toBe(a);
    expect(setOff(a, 'scale', false)).toBe(src);
  });

  it('a section without a line of its own gets one under its table, and loses it when it says nothing (decision 016)', () => {
    const song = EXAMPLES.pop.source;
    const off = setOff(song, 'hookBar', true);
    const lines = off.split('\n');
    expect(lines[lines.findIndex((l) => l.startsWith('&sections ')) + 1]).toBe('&hookBar off');
    expect(compileSource(off).off.has('cell:hookBar')).toBe(true);
    expect(compileSource(off).diagnostics).toEqual([]);
    expect(setOff(off, 'hookBar', false)).toBe(song);
    expect(setAttr(song, 'hookBar', 'label', '"the hook"')).toMatch(/^&hookBar label="the hook"$/m);
    // (not a section, not a cell: nothing to edit)
    expect(setOff(song, 'nowhere', true)).toBe(song);
    // a section's sheet turning it (it has nothing to turn): still a section, nothing wrong
    expect(compileSource(setShift(song, 'hookBar', 3)).diagnostics).toEqual([]);
    // a CRLF file stays CRLF, and comes back as it was
    const crlf = song.replace(/\n/g, '\r\n');
    const crlfOff = setOff(crlf, 'hookBar', true);
    expect(crlfOff.split('\n').every((l, i, all) => i === all.length - 1 || l.endsWith('\r'))).toBe(true);
    expect(setOff(crlfOff, 'hookBar', false)).toBe(crlf);
  });

  // law L10
  it('round-trips through the compiler: what the graph sets is what the code says', () => {
    const base = EXAMPLES.royal.source;
    const r = compileSource(setOff(setShift(base, 'key', 5), 'theme', true));
    expect(r.ok).toBe(true);
    expect(r.cells.get('key')!.shift).toBe(5);
    expect(r.off.has('cell:theme')).toBe(true);
    expect(compileSource(setOff(setShift(setShift(base, 'key', 5), 'key', 0), 'theme', false).replace(/\s+$/gm, '')).cells.get('key')!.shift).toBe(0);
  });

  it('splitComment leaves a quoted # or // alone, and setBraid keeps the label', () => {
    expect(splitComment('&m label="Intro # 1" 0 2 # c')).toEqual(['&m label="Intro # 1" 0 2 ', '# c']);
    expect(splitComment('&m label="a // b" 0')).toEqual(['&m label="a // b" 0', '']);
    expect(setBraid('&m step=4 label="Intro # 1" 0 2 4', 'm', ['0', '2', '5'])).toBe('&m step=4 label="Intro # 1" 0 2 5');
  });
  it('splitComment knows # from a sharp', () => {
    expect(splitComment('&a 6# 7 # comment')).toEqual(['&a 6# 7 ', '# comment']);
    expect(splitComment('&a 0 // x # y')).toEqual(['&a 0 ', '// x # y']);
  });
});

describe('editor operations', () => {
  const src = `&bar scan(27 23 26 24) step=84bpm      # the clock
&theme over=scale(minor, C) step=&bar 0@2 [0, 4, 7] &m[<<] ~   // tune
&mix [&theme * &lead,
      &pedal * &bass]
&lead s=saw loop=261.63 off`;

  it('splits words outside brackets', () => {
    expect(splitWords('&a [0, 4, 7] over=scale(minor, C) &b[1:3]')).toEqual(['&a', '[0, 4, 7]', 'over=scale(minor, C)', '&b[1:3]']);
  });

  it('reads a declaration: head, attributes, braid', () => {
    expect(declWords(src, 'theme')).toEqual({
      head: ['&theme'],
      attrs: ['over=scale(minor, C)', 'step=&bar'],
      braid: ['0@2', '[0, 4, 7]', '&m[<<]', '~'],
    });
    expect([...attrsOf(src, 'lead')]).toEqual([
      ['s', 'saw'],
      ['loop', '261.63'],
      ['off', ''],
    ]);
  });

  it('replaces a braid, keeping attributes and the comment', () => {
    const a = setBraid(src, 'theme', ['0', '2', '&m']);
    expect(a.split('\n')[1]).toMatch(/^&theme over=scale\(minor, C\) step=&bar 0 2 &m\s+\/\/ tune$/);
    expect(a.split('\n')[1].indexOf('//')).toBe(src.split('\n')[1].indexOf('//')); // the comment keeps its column
    expect(compileSource(setBraid(src, 'theme', ['0', '2', '4'])).cells.get('theme')!.units).toHaveLength(3);
    expect(setBraid(src, 'theme', []).split('\n')[1]).toMatch(/^&theme over=scale\(minor, C\) step=&bar\s+\/\/ tune$/);
    expect(setBraid(src, 'mix', ['0'])).toBe(src); // a mix over several lines is left alone
  });

  it('keeps a CRLF file’s line endings, with or without a comment', () => {
    const crlf = '&bar scan(1 1) step=90bpm\r\n&tune step=&bar 0 2 4\r\n&low step=&bar 0 # a pedal\r\n&last step=&bar 1';
    const a = setBraid(crlf, 'tune', ['0', '2', '4', '7']);
    expect(a).toBe('&bar scan(1 1) step=90bpm\r\n&tune step=&bar 0 2 4 7\r\n&low step=&bar 0 # a pedal\r\n&last step=&bar 1');
    expect(setBraid(crlf, 'low', ['5'])).toBe('&bar scan(1 1) step=90bpm\r\n&tune step=&bar 0 2 4\r\n&low step=&bar 5 # a pedal\r\n&last step=&bar 1');
    expect(setBraid(crlf, 'last', ['2'])).toBe(crlf.replace(/1$/, '2'));
    expect(setAttr(crlf, 'tune', 'label', '"t"').split('\n')[1]).toBe('&tune label="t" step=&bar 0 2 4\r');
  });

  it('writes a template copy’s attribute on its head, before from, never as a second definition (decision 065)', () => {
    // (`&call step=8n &gypsy` looks like a table of sections naming &gypsy: a from line that takes it says it is none)
    const piece = '&gypsy from gypsy &key // the call\r\n&call step=8n &gypsy';
    const shown = setAttr(piece, 'gypsy', 'show', 'braid');
    expect(shown).toBe('&gypsy show=braid from gypsy &key // the call\r\n&call step=8n &gypsy');
    expect(setAttr(shown, 'gypsy', 'show', 'pattern')).toBe(shown.replace('braid', 'pattern'));
    expect(setAttr(shown, 'gypsy', 'show', null)).toBe(piece);
    // (the main argument's attributes, after the id, are its own)
    expect(setAttr('&key from major label="the tonic" free(D)', 'key', 'label', '"k"')).toBe('&key label="k" from major label="the tonic" free(D)');
    // (several heads, or no arguments, maybe a collection: no head of its own to write on, so nothing is written)
    for (const taken of ['&bd, &sd from gm_kit\n&k step=8n &bd', '&bd from gm_kit\n&k step=8n &bd']) expect(setAttr(taken, 'bd', 'show', 'braid')).toBe(taken);
    // (a piece from the library: shown, it says what it said before)
    const swing = EXAMPLES.electroswing!.source;
    const said = (text: string) => compileSource(text).diagnostics.map((d) => d.message);
    expect(said(setAttr(swing, 'gypsy', 'show', 'braid'))).toEqual(said(swing));
    // (a flag goes there too, #686)
    expect(setOff(piece, 'gypsy', true)).toBe('&gypsy off from gypsy &key // the call\r\n&call step=8n &gypsy');
  });

  it('switches off a head a from line takes alone, before from, and the piece plays without it; and back, byte for byte (#686)', () => {
    const events = (text: string) => windowAt(planOf(text, undefined, { resolve: resolveSeed }), 0, 3).events;
    const meter = '&tempo step=120bpm\n&bar from bar &tempo\n&tick step=4n 0 2\n&v s=sine loop=C4\n&out map=sample [&tick * &v]';
    const walk =
      '&bar meter("4/4") step=120bpm\n&key scale(aeolian, A)\n&harm over=&key step=1m [0,2,4]\n&walk from walking_bass &harm\n&v s=sine loop=C2\n&out map=sample [&walk * &v, &harm * &v]';
    for (const [text, name, before, after] of [
      [meter, 'bar', 6, 0],
      [walk, 'walk', 12, 6],
    ] as const) {
      const off = setOff(text, name, true);
      expect(off).toBe(text.replace(`&${name} from`, `&${name} off from`));
      expect(compileSource(off).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
      expect([events(text).length, events(off).length]).toEqual([before, after]);
      // (as a line of the cell's own that says off plays: a meter switched off, nothing taps it)
      expect(setOff(off, name, true)).toBe(off);
      expect(setOff(off, name, false)).toBe(text);
      expect(offProblem(text, name)).toBeNull();
      expect(offProblem(off, name)).toBeNull();
    }
    expect(events(meter.replace('&bar from bar &tempo', '&bar off meter("4/4") step=&tempo'))).toHaveLength(0);
  });

  it('switches off a head among several after its name, before its comma or from (#684)', () => {
    const several = '&bass, &bassOut from bass_performer &bassline';
    expect(setOff(several, 'bassOut', true)).toBe('&bass, &bassOut off from bass_performer &bassline');
    expect(setOff(several, 'bass', true)).toBe('&bass off, &bassOut from bass_performer &bassline');
    expect(setOff(setOff(several, 'bass', true), 'bass', false)).toBe(several);
    expect(offProblem(several, 'bassOut')).toBeNull();
  });

  it('reads a template copy’s head’s attributes, the ones setAttr and setOff write there (#1019)', () => {
    expect([...attrsOf('&bar swing=&swing from bar &tempo', 'bar')]).toEqual([['swing', '&swing']]);
    expect(attrsOf('&key label="{mode} on {tonic}" from diatonic(mode=minor) &tonic', 'key').get('label')).toBe('"{mode} on {tonic}"');
    expect(attrsOf('&bar from bar &tempo', 'bar').size).toBe(0);
    // (a line that takes none of its arguments: a collection's cells, no head)
    expect(attrsOf('&bd from gm_kit\n&k step=8n &bd', 'bd').size).toBe(0);
    // (a head among several reads its own span, not its siblings')
    const three = '&a show=mix, &b off label="b", &c swing=8n:2/3 from three_heads &x';
    expect([...attrsOf(three, 'a')]).toEqual([['show', 'mix']]);
    expect([...attrsOf(three, 'b')]).toEqual([
      ['off', ''],
      ['label', '"b"'],
    ]);
    expect([...attrsOf(three, 'c')]).toEqual([['swing', '8n:2/3']]);
    // (a cell with its own declaration, as before)
    expect([...attrsOf('&v s=sine loop=C4', 'v')]).toEqual([
      ['s', 'sine'],
      ['loop', 'C4'],
    ]);
  });

  it('round-trips setAttr and setOff on every example’s template copy heads (#1019)', () => {
    let heads = 0;
    for (const e of Object.values(EXAMPLES)) {
      const r = compileSource(e.source, undefined, { resolve: resolveSeed });
      for (const t of r.takes ?? []) {
        for (const name of t.names ?? []) {
          const n = name.replace(/^&/, '');
          if (declLine(e.source, n) >= 0) continue;
          const set = setAttr(e.source, n, 'swing', '.6');
          if (set === e.source) continue;
          heads++;
          expect(attrsOf(set, n).get('swing')).toBe('.6');
          expect(attrsOf(setAttr(set, n, 'swing', null), n).has('swing')).toBe(false);
          expect(attrsOf(setOff(e.source, n, true), n).has('off')).toBe(true);
          // (the reads a cell's own declaration answers stay as they were: a head has no line of its own)
          expect(declWords(set, n)).toBeNull();
        }
      }
    }
    expect(heads).toBeGreaterThan(50);
  });

  it('says why it can’t switch off a collection’s cell, or a cell the piece hasn’t (#686)', () => {
    expect(offProblem('&bd from gm_kit\n&k step=8n &bd', 'bd')).toMatch(/^&bd is gm_kit's cell, given by a from line: take it in first/);
    expect(offProblem(src, 'nope')).toBe("&nope is no cell of this piece's to switch off");
    expect(offProblem(src, 'theme')).toBeNull();
  });

  it('step and loop are one setting', () => {
    const a = setTiming(src, 'lead', 'step', '440');
    expect(attrsOf(a, 'lead').get('step')).toBe('440');
    expect(attrsOf(a, 'lead').has('loop')).toBe(false);
  });

  it('a line reads its values one way: events, hold or ramp (#1027)', () => {
    const line = (s: string) => s.split('\n').find((l) => l.startsWith('&vib'));
    const v = '&vib loop=5 0 .1 -.1\n&x step=1 0';
    expect(line(setReading(v, 'vib', 'hold'))).toBe('&vib hold loop=5 0 .1 -.1');
    expect(line(setReading(setReading(v, 'vib', 'hold'), 'vib', 'ramp'))).toBe('&vib ramp loop=5 0 .1 -.1');
    expect(line(setReading('&vib ramp edge loop=5 0 .1 -.1', 'vib', 'hold'))).toBe('&vib hold loop=5 0 .1 -.1');
    expect(line(setReading('&vib map=lin loop=5 0 .1 -.1', 'vib', null))).toBe('&vib loop=5 0 .1 -.1');
    expect(setReading(v, 'vib', null)).toBe(v);
    // (a ramp that holds its last step: `edge` beside its `ramp`, wherever that is, #1180)
    expect(line(setReading(v, 'vib', 'ramp edge'))).toBe('&vib ramp edge loop=5 0 .1 -.1');
    expect(line(setReading('&vib tags="x" ramp loop=5 0 .1', 'vib', 'ramp edge'))).toBe('&vib tags="x" ramp edge loop=5 0 .1');
    expect(line(setReading('&vib ramp edge loop=5 0 .1 -.1', 'vib', 'ramp'))).toBe('&vib ramp loop=5 0 .1 -.1');
    expect(line(setReading('&vib ramp edge loop=5 0 .1 -.1', 'vib', null))).toBe('&vib loop=5 0 .1 -.1');
  });

  it('every example’s ramped line goes to ramp edge and back as it was, and no other line is written edge (#1180)', () => {
    let ramped = 0;
    for (const [key, { source }] of Object.entries(EXAMPLES)) {
      for (const l of source.split('\n')) {
        const name = /^&([A-Za-z_][A-Za-z0-9_]*)\s/.exec(l)?.[1];
        const words = name === undefined ? [] : splitWords(splitComment(l)[0]);
        if (name === undefined || !words.includes('ramp') || words.includes('edge')) continue;
        const edged = setReading(source, name, 'ramp edge');
        // (a comment keeps its column where it can, and moves where the line grows into it: the spaces before it are not compared)
        const spaced = (x: string) => x.replace(/ +/g, ' ');
        expect(spaced(edged), `${key} &${name}`).toBe(spaced(source.replace(l, l.replace(/\sramp(?=\s)/, ' ramp edge'))));
        const back = setReading(edged, name, 'ramp');
        expect(spaced(back), `${key} &${name}`).toBe(spaced(source));
        for (const r of ['hold', null] as const) expect(splitWords(declLineOf(setReading(edged, name, r), name))).not.toContain('edge');
        ramped++;
      }
    }
    expect(ramped).toBeGreaterThan(20);
  });

  it('deletes a cell, continuation lines included, and knows who used it', () => {
    expect(usersOf(src, 'theme')).toEqual(['mix']);
    expect(usersOf(src, 'bar')).toEqual(['theme']);
    const a = deleteCell(src, 'mix');
    expect(a.split('\n')).toHaveLength(3);
    expect(a).not.toMatch(/pedal/);
    expect(deleteCell(src, 'nope')).toBe(src);
  });

  it('adds a blank (chromatic) cell with a fresh name', () => {
    const a = addCell(src);
    expect(a.name).toBe('cell1');
    expect(addCell(a.source).name).toBe('cell2');
    const r = compileSource(a.source);
    expect(r.cells.get('cell1')).toMatchObject({ braid: 'blank', steps: 12 });
  });
});

describe('renaming and splitting', () => {
  const src = `&theme over=scale(minor, C) step=&bar 0 2 &m[<<] # &theme stays in comments
&themes 1 2
&mix [&theme * &lead]
&tune &theme &themes`;
  it('renames a cell and every reference, not look-alikes or comments', () => {
    const a = renameCell(src, 'theme', 'royal');
    expect(a).toBe(`&royal over=scale(minor, C) step=&bar 0 2 &m[<<] # &theme stays in comments
&themes 1 2
&mix [&royal * &lead]
&tune &royal &themes`);
    expect(renameCell(src, 'theme', 'themes')).toBe(src); // taken
    expect(renameCell(src, 'theme', '9x')).toBe(src); // invalid
  });
  it('says why a name won’t do', () => {
    expect(nameProblem(src, 'themes', 'theme')).toMatch(/already exists/);
    expect(nameProblem(src, 'a b')).toMatch(/Letters/);
    expect(nameProblem(src, 'theme', 'theme')).toBeNull();
  });
  it('splits a token: shares an elongation, else doubles', () => {
    expect(splitToken('4@2')).toEqual(['4', '4']);
    expect(splitToken('4@3')).toEqual(['4', '4@2']);
    expect(splitToken('&m[<<]')).toEqual(['&m[<<]', '&m[<<]']);
  });
});

describe('attributes with parentheses', () => {
  it('replaces or removes a value like free(0, 0..6) whole', () => {
    const src = '&s scan(2 2 1 2 2 2 1) shift=free(0, 0..6) step=cycle(&key)/2   # modes';
    const code = (t: string) => t.replace(/\s*#.*$/, '');
    expect(code(setAttr(src, 's', 'shift', '3'))).toBe('&s scan(2 2 1 2 2 2 1) shift=3 step=cycle(&key)/2');
    expect(code(setAttr(src, 's', 'step', null))).toBe('&s scan(2 2 1 2 2 2 1) shift=free(0, 0..6)');
    expect(setAttr(src, 's', 'shift', '3').indexOf('#')).toBe(src.indexOf('#')); // the comment keeps its column
  });
});

describe('quoted labels in edits', () => {
  it('a label is one word; setting it replaces it whole', () => {
    expect(splitWords('&key label="key: **{tonic}** [x]" shift=2 0 1')).toEqual(['&key', 'label="key: **{tonic}** [x]"', 'shift=2', '0', '1']);
    expect(setAttr('&key label="a b c" shift=2', 'key', 'label', '"d e"')).toBe('&key label="d e" shift=2');
    expect(setAttr('&key label="a b c" shift=2', 'key', 'label', null)).toBe('&key shift=2');
  });
});

describe('a free pitch class by name', () => {
  it('writes back by name: free(D) turned to E is free(E)', () => {
    const src = '&key shift=free(D)\n&t over=&key 0';
    const spec = compileSource(src).cells.get('key')!.frees[0];
    expect(setFree(src, spec, 4)).toBe('&key shift=free(E)\n&t over=&key 0');
  });
});

describe('a moving parameter’s value is read and rewritten whole (#470)', () => {
  const t = '&v s=saw loop=C2 lpf=70..4800 * &eg * &lfo lpq=8 # c';

  it('attrsOf: the range and every * term after it', () => {
    expect(attrsOf(t, 'v').get('lpf')).toBe('70..4800 * &eg * &lfo');
    expect(attrsOf(t, 'v').get('lpq')).toBe('8');
    // (written without spaces it is one word, as it always was)
    expect(attrsOf('&v s=saw lpf=70..4800*&eg', 'v').get('lpf')).toBe('70..4800*&eg');
  });

  it('declWords: the factors are the attribute’s, not words of the braid', () => {
    const w = declWords('&v lpf=200..3000 * &fenv s=saw 0 2 4', 'v')!;
    expect(w.attrs).toEqual(['lpf=200..3000 * &fenv', 's=saw']);
    expect(w.braid).toEqual(['0', '2', '4']);
  });

  it('setAttr replaces the value whole, and removes it whole (a comment kept at its column)', () => {
    const bare = t.replace(/ # c$/, '');
    expect(setAttr(bare, 'v', 'lpf', '70..4800 * &eg')).toBe('&v s=saw loop=C2 lpf=70..4800 * &eg lpq=8');
    expect(setAttr(bare, 'v', 'lpf', '1200')).toBe('&v s=saw loop=C2 lpf=1200 lpq=8');
    expect(setAttr(bare, 'v', 'lpf', null)).toBe('&v s=saw loop=C2 lpq=8');
    expect(setAttr(t, 'v', 'lpf', '1200').indexOf('#')).toBe(t.indexOf('#'));
    // (a value with parentheses or quotes, as before)
    expect(setAttr('&t step=free(0, 0..6) 0 2', 't', 'step', '8n')).toBe('&t step=8n 0 2');
    expect(setAttr('&t label="a b" 0', 't', 'label', '"c"')).toBe('&t label="c" 0');
  });

  it('attrValue: its parts, for a frontend that sets the range and keeps the cells', () => {
    const code = t.split('#')[0]!;
    const v = attrValue(code, 'lpf')!;
    expect([v.base, v.factors]).toEqual(['70..4800', ['&eg', '&lfo']]);
    expect(code.slice(v.start, v.end)).toBe('70..4800 * &eg * &lfo');
    expect(setAttr(t, 'v', 'lpf', [`400..1600`, ...v.factors].join(' * '))).toBe('&v s=saw loop=C2 lpf=400..1600 * &eg * &lfo lpq=8 # c');
    expect(attrValue(code, 'hpf')).toBeNull();
  });
});
