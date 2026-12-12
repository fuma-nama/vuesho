export function createIds(prefix: string) {
  const of = (name: string) => `${prefix}-${name}`;

  return {
    of,
    sheet: of("sheet"),
    linework: of("linework"),
    pen: of("pen"),
    rays: of("rays"),
    scene: of("scene"),
    levels: of("levels"),
    sources: of("sources"),
    ring: of("ring"),
    pin: of("pin"),
    ties: of("ties"),
    plates: of("plates"),
    ghosts: of("ghosts"),
    glitches: of("glitches"),
    still: of("still"),
    band: of("band"),
    disc: of("disc"),
    marks: of("marks"),
    hatch: of("hatch"),
    neg: of("neg"),
    mosaic: of("mosaic"),
    coarse: of("coarse"),
    sweepLight: of("sweep-light"),
    sweepDark: of("sweep-dark"),
    scan: of("scan"),
    dither: of("dither"),
  };
}

export type HeroIds = ReturnType<typeof createIds>;
