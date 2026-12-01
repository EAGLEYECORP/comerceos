export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="mb-2 h-6 w-48 rounded bg-muted" />
      <div className="mb-8 h-4 w-72 rounded bg-muted" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 rounded-card bg-muted" />)}
      </div>
    </div>
  );
}
