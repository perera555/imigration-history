/** Unknown share link, or the owner turned sharing off / made a new link. */
export default function ShareNotFound() {
  return (
    <div className="panel mx-auto max-w-xl p-10 text-center">
      <p className="font-serif text-2xl font-bold text-navy">This link doesn&apos;t work any more</p>
      <p className="mt-2 text-ink-soft">
        The owner of this travel record has turned sharing off or made a new link. Ask them to send you the current link.
      </p>
    </div>
  );
}
