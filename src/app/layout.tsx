import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TCSS | School Management System",
  description:
    "The Creative Schooling System - A Project of RHB Group",
};

export default function RootLayout({
  children,
  modal,
}: Readonly<{
  children: React.ReactNode;
  modal: React.ReactNode;
}>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body>
        {children}
        {modal}
      </body>
    </html>
  );
}