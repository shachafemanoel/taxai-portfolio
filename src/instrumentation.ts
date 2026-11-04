/** Runs once per Next.js server process. Patches broken Node `localStorage`. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('@/lib/fix-node-localstorage');
  }
}
