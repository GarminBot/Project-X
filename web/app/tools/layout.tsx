// Eigener Titel für /tools. Die Seite selbst ist eine Client-Komponente
// ("use client") und kann deshalb kein `metadata` exportieren — ohne dieses
// Layout stand im Browser-Tab der generische Seitentitel der ganzen App.
export const metadata = { title: "Lauf-Tools — AI-Coach" };

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
