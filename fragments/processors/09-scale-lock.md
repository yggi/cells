---
id: scale_lock
source: seed
---

```cells
&locked from (&key, &snap) &in
&locked over=&key snap=&snap [&in]
&key scale(aeolian)
&snap free(0, 0..3, "nearest down up off")
```

What sounds, each note moved onto the key (`snap=`, #1246). `key` is the scale (C minor), `snap` how: 0 to the nearest degree, a tie going down, 1 to the one below, 2 above, 3 off.

**Takes what sounds**, a mix, and gives a mix: `through scale_lock` on a voice, or `&x from scale_lock [&tune * &voice]`.

The facet `processor`, with no style: taken by its name (decisions 090, 150).
