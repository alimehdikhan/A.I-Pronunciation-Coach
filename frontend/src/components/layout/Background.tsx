/** Quiet backdrop: the flat system background with one faint wash of the accent along the top of the window. */
export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background">
      <div className="absolute inset-x-0 top-0 h-[46vh] bg-[radial-gradient(70%_100%_at_50%_0%,rgb(0_113_227/0.05),transparent)] dark:bg-[radial-gradient(70%_100%_at_50%_0%,rgb(10_132_255/0.09),transparent)]" />
    </div>
  )
}
