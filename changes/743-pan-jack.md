### Added

- A voice offers `pan=` as a jack (`MOVING` lists `pan`, #743). Patching a cell into a `pan=` that isn't written opens it at zero depth at the centre, `pan=.5...5 * &cell`, so nothing moves until the range is opened (decision 067 §4); pulled out, the line is as it was. Where a place is written, the cable is a factor, as for `lpf=` (`pan=.2..1 * &lfo`, or `pan=.2...2 * &lfo` at zero depth). An instrument doesn't offer it, because a mix refuses `pan=`. Cell studio's patch view shows the jack from its next pin. No piece plays differently: offering a jack writes nothing.
