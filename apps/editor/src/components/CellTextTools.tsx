const choices = [
  ['font-family', 'Font', ['serif', 'sans-serif', 'monospace']],
  ['font-size', 'Size', [8, 10, 12, 14, 16, 18, 20, 24, 32, 40, 48].map(size => size + 'px')],
  ['font-weight', 'Weight', ['normal', 'bold']],
  ['font-style', 'Style', ['normal', 'italic']],
  ['text-decoration', 'Decoration', ['none', 'underline', 'line-through']],
  ['text-align', 'Alignment', ['left', 'center', 'right', 'justify']],
] as const;

export function CellTextTools({ css, update }: { css: string; update: (css: string | null) => void }) {
  const style = document.createElement('span').style;
  style.cssText = css;
  function change(property: string, value: string) {
    style.setProperty(property, value);
    // Printed headers and footers have paragraph-level defaults for these properties.
    if (['font-size', 'font-weight', 'color'].includes(property)) {
      style.setProperty('--pdf-cell-' + property, value);
    }
    update(style.cssText || null);
  }
  const rgb = style.color.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  const color = rgb ? '#' + rgb.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('') : '#000000';
  return <details className="tool-menu"><summary>Cell text style</summary><div>
    {choices.map(([property, label, options]) =>
      <label key={property}>{label}<select value={style.getPropertyValue(property)} onChange={e => change(property, e.target.value)}>
        <option value="">Default</option>
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </select></label>)}
    <label>Text colour<input type="color" value={color} onChange={e => change('color', e.target.value)} /></label>
    <button type="button" onClick={() => change('color', '')}>Reset cell text colour</button>
  </div></details>;
}
