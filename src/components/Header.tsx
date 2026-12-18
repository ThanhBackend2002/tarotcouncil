import { BookOpen, Layers, LifeBuoy, NotebookPen, Settings } from 'lucide-react';
import { useUi, type Tab } from '../store/ui';

const tabs: [Tab, string, typeof BookOpen][] = [
  ['reading', 'Bàn bài', Layers], ['journal', 'Nhật ký', NotebookPen], ['library', 'Thư viện', BookOpen], ['settings', 'Cài đặt', Settings],
];

export function Header() {
  const { tab, setTab, openSupport } = useUi();
  return <header className="tc-header">
    <div className="flex items-center gap-2 font-serif text-xl tracking-tight">
      <svg aria-hidden viewBox="0 0 40 40" className="size-9 text-accent-fg" fill="none" stroke="currentColor">
        <circle cx="20" cy="20" r="15"/><path d="M20 0Q22 18 38 20Q22 22 20 40Q18 22 2 20Q18 18 20 0ZM8 8L32 32M32 8L8 32"/><circle cx="20" cy="20" r="4" fill="currentColor"/>
      </svg>TarotCouncil
    </div>
    <nav aria-label="Điều hướng" className="flex items-stretch gap-1 self-stretch">
      {tabs.map(([id, title, Icon]) => <button key={id} onClick={() => setTab(id)} aria-current={id === tab ? 'page' : undefined}>
        <Icon aria-hidden className="size-4"/>{title}
      </button>)}
    </nav>
    <button className="flex items-center gap-2 text-sm text-fg-muted hover:text-accent-fg" onClick={() => openSupport('manual')}>
      <LifeBuoy className="size-4"/>Cần hỗ trợ?
    </button>
  </header>;
}
