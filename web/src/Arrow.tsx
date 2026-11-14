/** La flèche ronde au bout d'une pilule `.todo`. */
export function Arrow() {
  return (
    <span className="todo__arrow" aria-hidden="true">
      <svg viewBox="0 0 18 18">
        <path d="M4 9h10M10 5l4 4-4 4" />
      </svg>
    </span>
  )
}
