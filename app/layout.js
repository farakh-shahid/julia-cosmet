import "./globals.css";

export const metadata = {
  title: "Julia Cosmet — Orders",
  description: "Upload a supplier order PDF, scan or search products, and download the filled order sheet.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
