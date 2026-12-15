import './Loader.css'

// Shows a small spinner with a label that screen readers announce.
function Loader({ label }: { label: string }) {
  return (
    <div className="loader" role="status">
      <span className="loader__spinner" aria-hidden="true" />
      {label}
    </div>
  )
}

export default Loader
