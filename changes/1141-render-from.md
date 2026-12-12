### Fixed

- `pieceAudio` from a second past 0 (`from` > 0) strikes the notes under way there for the rest of their length, as the live player's seek does (`struckAt`, begun up to `REACH_BACK` before it): they were silent until the next onset (#1141). A render from 0 is unchanged, to the bit.
