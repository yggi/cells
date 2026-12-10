### Added

- Engine, patch, part (decision 131, #1129).
  - The seed's engines, each with a parameter set: `drumkit`, `synthbass`, `acidbass`, `synthlead`, `synthstab`, `synthpad`, `synthfx`.
  - Their patches, each a fragment that takes an engine with its settings and whose own signature is its panel: `zell_bass`, `zell_arp`, `zell_lead`, `hypercell_kit`, `hypercell_stab`, `hypercell_hook`, `brothers_kit`, `brothers_stab`, `brothers_sub`, `brothers_fx`, `wales_kit`, `wales_bleep`.
  - `instrumentOf(…).engine` names the engine a patch takes.
  - None has a style point, so no query moves.
- The example `42wales`: drill'n'bass, an original in the manner of Aphex Twin's *54 Cymru Beats*, 2:40, on the engines and patches.

### Changed

- Zelluläre Aktivität, Hypercell and Cellular Brothers play on the seed's engines and patches, each part's head writing its `loop=` alone. A frontend that takes their voices by name finds them as before. Hypercell's hook is one head, `&hookV`, in place of `&sawA` and `&sawB`.
  - Zelluläre Aktivität and Hypercell sound identical (S1).
  - Cellular Brothers moves by three unifications the owner accepted (#1129), its loudness by 0.08 dB:
    - its kick's pitch drop decays in 50 ms, not 60;
    - its riser opens from 300 Hz, not 400;
    - its sub passes the bass engine's low-pass at 6 kHz.
- S1 also hears a Q of 1 and a send of 0 as not written (an echo sent nothing takes its time and feedback with it), a knob beside a moving cell as folded into its range, and an envelope by its four values (decision 070 §5).
