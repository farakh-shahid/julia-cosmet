import "./globals.css";

export const metadata = {
  title: "Julia Cosmet — Order Sheet",
  description: "Upload a supplier order PDF, match a product photo, and write quantities back to the original sheet.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
