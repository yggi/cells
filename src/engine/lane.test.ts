// The seed's lane (decision 143: a lane is the unit; #1240): a copy plays as its lines written in (law L9), a kit is a
// lane a sound with no bound on how many, and each copy's sliders are its controls, kept on the copy's from line (#1264).
// law L9
import { describe, expect, it } from 'vitest';
import { compileSource } from './compile';
import { eventsBetween, plan } from './realize';
import { codeShifts } from './program';
import { controlsOf } from './addresses';
import { withHeld } from './held';
import { resolveSeed } from '../repository/library';

const lines = (...xs: string[]) => xs.join('\n');
const compiled = (text: string) => {
  const r = compileSource(text, undefined, { resolve: resolveSeed });
  expect(r.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message)).toEqual([]);
  return r;
};
const notes = (text: string) =>
  eventsBetween(plan(compiled(text), codeShifts(compiled(text))), 0, 4).map(
    (e) => `${e.at.toFixed(4)}+${e.dur.toFixed(4)}:${Math.round(e.freq)}:${(e.levels ?? []).map((l) => l.level.toFixed(3)).join(',')}`,
  );
const HEAD = ['&bar meter("4/4") step=120bpm', '&tick step=16n 0', '&bd, &sd from gm_kit'];
/** The lane's lines, written in under a name's prefix, its braids as given. */
const written_ = (name: string, voice: string, braids: Record<string, string>) =>
  lines(
    `&${name} [(&${name}_root + &${name}_notes + &${name}_shift) * &${name}_velocity * &${voice}]`,
    `&${name}_root 0`,
    `&${name}_shift free(0, -48..48)`,
    `&${name}_notes step=&tick legato=&${name}_gate chance=&${name}_chance free(${braids.notes})`,
    `&${name}_velocity map=amp step=&tick free(${braids.velocity})`,
    `&${name}_gate step=&tick free(${braids.gate})`,
    `&${name}_chance step=&tick free(${braids.chance})`,
    `&${name}_ratchet step=&tick free(${braids.ratchet})`,
  );
const DEFAULT = {
  notes: '0*&R? ~ ~ ~ 0*&R? ~ ~ ~ 0*&R? ~ ~ ~ 0*&R? ~ ~ ~',
  velocity: '1!16',
  gate: '.5!16',
  chance: '0!16',
  ratchet: '1!16',
};

describe('a lane copy is its lines written in (L9)', () => {
  it('a kit of two lanes plays as the two written in', () => {
    const copies = lines(...HEAD, '&kick from lane(clock=&tick, voice=&bd)', '&snare from lane(clock=&tick, voice=&sd)', '&out map=midi(10) [&kick, &snare]');
    const by = (n: string) => ({ ...DEFAULT, notes: DEFAULT.notes.replace(/&R/g, `&${n}_ratchet`) });
    const out = lines(...HEAD, written_('kick', 'bd', by('kick')), written_('snare', 'sd', by('snare')), '&out map=midi(10) [&kick, &snare]');
    expect(notes(copies)).toEqual(notes(out));
    expect(notes(copies).length).toBe(2 * 8);
  });
  it('sixteen lanes, as a drum machine’s, each its own controls: no bound on them', () => {
    const kit = Array.from({ length: 16 }, (_, i) => `&l${i} from lane(clock=&tick, voice=&bd)`);
    const text = lines(...HEAD, ...kit, `&out map=midi(10) [${kit.map((_, i) => `&l${i}`).join(', ')}]`);
    const controls = controlsOf(compiled(text), text);
    expect(controls.filter((c) => c.address.endsWith('/braid')).length).toBe(16 * 5);
    expect(controls.filter((c) => c.address.endsWith('_shift/param:value')).length).toBe(16);
  });
});

describe('a copy’s sliders are its controls, kept on its from line (#1264)', () => {
  const kit = lines(...HEAD, '&kick from lane(clock=&tick, voice=&bd)', '&snare from lane(clock=&tick, voice=&sd)', '&out map=midi(10) [&kick, &snare]');
  it('every slider of every copy is a control, by the copy’s name', () => {
    const controls = controlsOf(compiled(kit), kit);
    for (const lane of ['kick', 'snare'])
      expect(controls.filter((c) => c.cell.startsWith(`${lane}_`)).map((c) => c.address)).toEqual(
        ['shift/param:value', 'notes/braid', 'velocity/braid', 'gate/braid', 'chance/braid', 'ratchet/braid'].map((a) => `${lane}_${a}`),
      );
  });
  it('kept, a moved slider is written on the copy’s from line by its name, plays as moved and holds its address', () => {
    const r = compiled(kit);
    const at = (address: string) => controlsOf(r, kit).find((c) => c.address === address)!;
    const kept = withHeld(
      kit,
      r,
      new Map<number, number | string>([
        [at('kick_notes/braid').index, '0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~'],
        [at('kick_velocity/braid').index, '.5!16'],
      ]),
    );
    expect(kept.split('\n')[HEAD.length]).toBe('&kick from lane(clock=&tick, voice=&bd, notes=free(0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~), velocity=free(.5!16))');
    expect(kept.split('\n').length).toBe(kit.split('\n').length);
    const again = controlsOf(compiled(kept), kept);
    expect(again.find((c) => c.address === 'kick_notes/braid')).toMatchObject({ spec: { braid: '0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~' } });
    // (the kick plays eight hits a bar at half, the snare as it was)
    const out = lines(
      ...HEAD,
      written_('kick', 'bd', { ...DEFAULT, notes: '0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~', velocity: '.5!16' }),
      '&snare from lane(clock=&tick, voice=&sd)',
      '&out map=midi(10) [&kick, &snare]',
    );
    expect(notes(kept)).toEqual(notes(out));
    // (kept again: the keyword moved in place)
    const twice = withHeld(kept, compiled(kept), new Map([[again.find((c) => c.address === 'kick_velocity/braid')!.index, '1!16']]));
    expect(twice.split('\n')[HEAD.length]).toBe('&kick from lane(clock=&tick, voice=&bd, notes=free(0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~ 0 ~), velocity=free(1!16))');
  });
  it('any cell of a template but its heads is passed by name; a head or a name it lacks says so', () => {
    const one = (args: string) => lines(...HEAD, `&kick from lane(clock=&tick, voice=&bd${args})`, '&out map=midi(10) [&kick]');
    expect(notes(one(', root=7'))).toEqual(notes(one('')).map((n) => n.replace(/:(\d+):/, (_, f: string) => `:${Math.round(Number(f) * 2 ** (7 / 12))}:`)));
    expect(notes(one(', notes=free(0 ~ 0 ~)')).length).toBe(16); // two of every four steps, over two bars
    const said = (args: string) => compileSource(one(args), undefined, { resolve: resolveSeed }).diagnostics.map((d) => d.message);
    expect(said(', lane=1').join(' ')).toMatch(/takes no lane=: .*&lane is its head/);
    expect(said(', nope=1').join(' ')).toMatch(/takes no nope=: .*nor a cell of that name/);
  });
});
