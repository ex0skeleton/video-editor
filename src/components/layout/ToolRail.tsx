import React from 'react';
import {
  Captions,
  ChevronsRight,
  Diamond,
  FolderOpen,
  Sliders,
  Smile,
  Sparkles,
  Type,
} from 'lucide-react';
import { SectionId } from '../../core/types/editor';
import { useEditorStore } from '../../core/state/useEditorStore';

const RAIL_ITEMS: { id: SectionId; label: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { id: 'assets', label: 'Assets', icon: FolderOpen },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'overlays', label: 'Overlay', icon: Smile },
  { id: 'effects', label: 'Effects', icon: Sparkles },
  { id: 'transitions', label: 'Trans', icon: ChevronsRight },
  { id: 'captions', label: 'CC', icon: Captions },
  { id: 'audio', label: 'Audio', icon: Sliders },
  { id: 'keyframes', label: 'Keys', icon: Diamond },
];

/**
 * Left vertical icon rail matching the reference screenshot.
 * Clicking a section triggers lazy dynamic loading of that feature module.
 */
export function ToolRail() {
  const { activeSection, setActiveSection } = useEditorStore();

  return (
    <nav className="tool-rail" aria-label="Editor tool sections">
      {RAIL_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeSection === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`tool-rail-btn ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
            title={item.label}
            onClick={() => setActiveSection(item.id)}
          >
            <Icon size={17} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
