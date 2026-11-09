// Shown right away when a menu item is clicked, while the server prepares the page.
export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Yuklanmoqda">
      <div className="space-y-2">
        <div className="h-7 w-56 rounded-lg bg-black/[.06]" />
        <div className="h-4 w-80 max-w-full rounded bg-black/[.04]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 rounded-2xl bg-black/[.04]" />
        ))}
      </div>
      <div className="space-y-3 rounded-2xl bg-black/[.03] p-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-5 rounded bg-black/[.05]" />
        ))}
      </div>
    </div>
  );
}
