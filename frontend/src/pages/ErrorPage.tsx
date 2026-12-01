import { isRouteErrorResponse, Link, useRouteError } from 'react-router'

// Koristi se i kao ruta '*' (tada greške nema – nepostojeći URL) i kao errorElement (pukla komponenta)
export default function ErrorPage() {
  const error = useRouteError()
  const notFound = !error || (isRouteErrorResponse(error) && error.status === 404)

  return (
    <div className="mx-auto max-w-md space-y-4 py-16 text-center">
      <p className="text-6xl font-bold text-primary">{notFound ? '404' : 'Oops'}</p>
      <h1 className="text-2xl font-semibold">{notFound ? 'Page not found' : 'Something went wrong'}</h1>
      <p className="text-black/60">
        {notFound
          ? "The page you're looking for doesn't exist or has been moved."
          : 'An unexpected error occurred. Try reloading the page.'}
      </p>
      <Link
        to="/projects"
        className="inline-block rounded-md bg-primary-dark px-4 py-2 text-sm font-semibold text-white hover:bg-primary"
      >
        Back to projects
      </Link>
    </div>
  )
}
