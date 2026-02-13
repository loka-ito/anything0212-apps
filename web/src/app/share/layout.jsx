export default function ShareLayout({ children }) {
  // Share pages must be accessible without the main AppShell (sidebar, etc.).
  // Keep this layout intentionally minimal.
  return children;
}
