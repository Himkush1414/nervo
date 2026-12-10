export default function Home() {
  return (
    <>
      <section aria-labelledby="hero-title" className="pb-12 pt-16">
        <h1 id="hero-title" className="text-4xl font-bold leading-tight">
          Say what this app does, for whom, in one line
        </h1>
        <p className="mt-4 text-lg text-text-muted">
          Replace this with two sentences about the job people come here to do. Use real facts only:
          if you don't have numbers or quotes yet, leave them out.
        </p>
        <a
          href="#how"
          className="mt-6 inline-block min-h-11 rounded-md bg-primary px-6 py-3 font-semibold text-primary-contrast no-underline transition-colors hover:bg-text focus-visible:bg-text active:bg-text-muted"
        >
          See how it works
        </a>
      </section>

      <section id="how" aria-labelledby="how-title" className="py-12">
        <h2 id="how-title" className="text-2xl font-bold">
          How it works
        </h2>
        <ol className="mt-6 grid list-decimal gap-6 pl-6">
          <li>
            <h3 className="font-semibold">First step</h3>
            <p>What the person does or gets first.</p>
          </li>
          <li>
            <h3 className="font-semibold">Second step</h3>
            <p>What happens next, in plain words.</p>
          </li>
          <li>
            <h3 className="font-semibold">Third step</h3>
            <p>The result they can expect.</p>
          </li>
        </ol>
      </section>
    </>
  );
}
