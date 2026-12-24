'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="content">
      <h1>This page could not load</h1>
      <p>Try again, or return to Mileway home.</p>
      <button onClick={reset}>Retry</button>
      <a href="/">Home</a>
    </main>
  );
}
