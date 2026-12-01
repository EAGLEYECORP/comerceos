export default function SiteNotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-32 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="cos-muted mt-3">The page you’re looking for doesn’t exist or has moved.</p>
      <a href="/" className="cos-btn mt-8">Back to the homepage</a>
    </div>
  );
}
