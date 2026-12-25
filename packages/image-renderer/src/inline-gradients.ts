const PATTERN =
  /<pattern id="(satori_pattern_[^"]+)" x="0" y="0" width="1" height="1" patternUnits="objectBoundingBox">(.*?)<\/pattern>/gs;
const LINEAR = /<linearGradient id="[^"]+"(.*?<\/linearGradient>)/s;
const RADIAL =
  /<radialGradient id="[^"]+">(.*?<\/radialGradient>).*<circle cx="([^"]+)" cy="([^"]+)" .*?\br="([^"]+)"/s;

/**
 * Turns satori's gradients into plain SVG ones.
 *
 * satori draws every CSS gradient as a pattern: a tile that is itself an
 * image, painted on the side and then copied over. That is most of the
 * drawing time of an image with a few full-size gradients. When the tile
 * covers the element exactly, which is any gradient without a
 * `background-size`, the gradient can fill the element directly.
 *
 * The replacement takes the pattern's id, so what refers to it still does.
 */
export function inlineGradients(svg: string): string {
  return svg.replace(PATTERN, (pattern, id: string, content: string) => {
    const use = svg.match(
      new RegExp(
        `x="([^"]+)" y="([^"]+)" (width="[^"]+" height="[^"]+") fill="url\\(#${id}\\)"`,
      ),
    );
    if (!use) return pattern;
    const [, x, y, size] = use;
    if (!content.includes(`<rect x="0" y="0" ${size}`)) return pattern;

    const linear = content.match(LINEAR);
    if (linear) return `<linearGradient id="${id}"${linear[1]}`;

    const radial = content.match(RADIAL);
    if (radial) {
      const [, stops, cx, cy, r] = radial;
      return `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" gradientTransform="translate(${x} ${y})" cx="${cx}" cy="${cy}" r="${r}">${stops}`;
    }
    return pattern;
  });
}
