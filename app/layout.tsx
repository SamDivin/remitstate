import "./globals.css";
export const metadata = {
  title: "RemitState | Sam Divin",
  description:
    "Cross-border transfer milestones. Explicit states, inspectable evidence.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
