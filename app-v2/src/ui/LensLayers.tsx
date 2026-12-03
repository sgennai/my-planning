// Navigation 2.2 preview: what a glass control holds when it wears Liquid Glass B+B (ui/liquid.ts). The lens (an
// empty window the engine fills with a copy of the article, ui/lens.ts) and its tint, under the control's own
// icons; the edge over everything. Decorative only: hidden from assistive technology, inert, never hit by a tap.
export function LensLayers() {
  return (
    <>
      <span className="lq-lens" aria-hidden inert><span className="lq-clip"><span className="lq-in" /></span></span>
      <span className="lq-tint" aria-hidden />
    </>
  );
}

/** The edge over everything; under the icons, the legibility veil (ui/legibility.ts), clear unless an icon needs it. */
export function RimLayer() {
  return <><span className="lq-veil" aria-hidden /><span className="lq-rim" aria-hidden /></>;
}
