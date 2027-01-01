### Added
- **`{lap}` is a label field** (yggi/cell-studio#29): how many times a cell has come round, from 0. A frontend that fills labels fills it too (`LABEL_FIELDS`); the warning on it is gone.
- **`sectionTime` from `@yggi/cells/inspect`** (yggi/cell-studio#29), with its type `SectionTime`: where a moment is in the time of the section that steps a cell, for a frontend that draws a playhead. It was reached only by its module path.
