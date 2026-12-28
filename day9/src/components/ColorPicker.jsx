import { PRODUCT_COLORS } from '../colors.js'

export default function ColorPicker({ value, onChange }) {
  return (
    <fieldset className="color-picker">
      <legend className="visually-hidden">제품 색상</legend>
      {PRODUCT_COLORS.map((color) => (
        <label key={color.value} className="swatch" title={color.name}>
          <input
            type="radio"
            name="product-color"
            className="visually-hidden"
            aria-label={color.name}
            checked={value === color.value}
            onChange={() => onChange(color.value)}
          />
          <span className="swatch-dot" style={{ background: color.value }} />
        </label>
      ))}
    </fieldset>
  )
}
