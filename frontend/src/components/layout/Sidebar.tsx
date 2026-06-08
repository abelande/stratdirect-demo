import { Link, useLocation } from 'react-router-dom';
import { useState, useRef } from 'react';
import {
  LayoutDashboard,
  Wand2,
  BookOpen,
  FileCode2,
  LineChart,
  Repeat2,
  GitCompareArrows,
  Landmark,
  Terminal,
  Bell,
  Settings,
  ChevronDown,
  ChevronRight,
  Activity,
} from 'lucide-react';
import type { ModuleName } from '../../types';
import { usePipelineStore } from '../../store/pipelineStore';
import { StatusBadge } from '../common/StatusBadge';

interface NavItem {
  path: string;
  label: string;
  module: ModuleName;
  icon: React.ElementType;
}

interface NavSector {
  title: string;
  items: NavItem[];
}

const SECTORS: NavSector[] = [
  {
    title: 'STRATEGIST',
    items: [
      { path: '/strategy-assistant', label: 'Strategy Assistant', module: 'strategy', icon: Wand2 },
      { path: '/strategy-explainer', label: 'Strategy Explainer', module: 'strategy', icon: BookOpen },
      { path: '/strategies', label: 'Strategy Editor', module: 'strategy', icon: FileCode2 },
    ],
  },
  {
    title: 'ANALYTICS',
    items: [
      { path: '/backtest', label: 'Backtesting', module: 'backtest', icon: LineChart },
      { path: '/walkforward', label: 'Walk-Forward', module: 'walkforward', icon: Repeat2 },
      { path: '/comparisons', label: 'Comparisons', module: 'comparison', icon: GitCompareArrows },
    ],
  },
  {
    title: 'EXECUTION',
    items: [
      { path: '/account-hub', label: 'Account Hub', module: 'execution', icon: Landmark },
      { path: '/execution', label: 'Execution Terminal', module: 'execution', icon: Terminal },
    ],
  },
];

const BOTTOM_NAV: NavItem[] = [
  { path: '/notifications', label: 'Notifications', module: 'notifications', icon: Bell },
  { path: '/settings', label: 'Settings', module: 'settings', icon: Settings },
];

export function Sidebar() {
  const location = useLocation();
  const modules = usePipelineStore((s) => s.modules);
  const [expandedSectors, setExpandedSectors] = useState<Set<string>>(
    new Set(SECTORS.map(s => s.title))
  );
  const brandRef = useRef<HTMLDivElement>(null);

  const toggleSector = (title: string) => {
    setExpandedSectors(prev => {
      const next = new Set(prev);
      if (next.has(title)) {
        next.delete(title);
      } else {
        next.add(title);
      }
      return next;
    });
  };

  const handleBrandMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = brandRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.style.transform = `perspective(500px) rotateX(${y * -8}deg) rotateY(${x * 8}deg)`;
  };

  const handleBrandMouseLeave = () => {
    const el = brandRef.current;
    if (el) el.style.transform = 'perspective(500px) rotateX(0deg) rotateY(0deg)';
  };

  const renderNavItem = (item: NavItem) => {
    const active = location.pathname === item.path;
    const mod = modules[item.module];
    const Icon = item.icon;
    return (
      <Link
        key={item.path}
        to={item.path}
        className={`group flex items-center gap-3 px-4 py-2.5 text-sm rounded-r-lg transition-all duration-200 cursor-pointer relative
          ${active
            ? 'text-white bg-white/[0.06]'
            : 'text-gray-400 hover:text-white hover:bg-white/[0.03]'
          }`}
        style={active ? {
          borderLeft: '2px solid #22C55E',
          boxShadow: 'inset 4px 0 12px rgba(34, 197, 94, 0.2), 0 0 20px rgba(34, 197, 94, 0.1)',
        } : {
          borderLeft: '2px solid transparent',
        }}
      >
        <Icon
          className={`w-4 h-4 shrink-0 transition-all duration-200
            ${active
              ? 'text-[#22C55E]'
              : 'text-gray-500 group-hover:text-gray-300 group-hover:translate-x-0.5'
            }`}
          style={active ? { filter: 'drop-shadow(0 0 6px rgba(34,197,94,0.6))' } : undefined}
        />
        <span className="truncate group-hover:translate-x-0.5 transition-transform duration-200">
          {item.label}
        </span>
        {mod?.status !== 'pending' && mod?.status && (
          <div className="ml-auto">
            <StatusBadge status={mod.status} />
          </div>
        )}
      </Link>
    );
  };

  return (
    <aside
      className="w-64 h-screen fixed left-0 top-0 flex flex-col z-30"
      style={{
        background: 'rgba(0, 0, 0, 0.92)',
        backdropFilter: 'blur(24px)',
        WebkitBackdropFilter: 'blur(24px)',
        borderRight: '1px solid rgba(255, 255, 255, 0.06)',
      }}
    >
      {/* Brand Area — 3D Tilt */}
      <div
        ref={brandRef}
        onMouseMove={handleBrandMouseMove}
        onMouseLeave={handleBrandMouseLeave}
        className="p-5 border-b border-white/[0.06] transition-transform duration-300 ease-out cursor-default"
        style={{ transformStyle: 'preserve-3d' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-9 h-9 rounded-lg flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, #22C55E, #06B6D4)',
              boxShadow: '0 0 20px rgba(34, 197, 94, 0.3)',
            }}
          >
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gradient-green font-['Fira_Code']">
              QuantLab
            </h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-[0.2em]">
              Trading Terminal
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 py-3 overflow-y-auto">
        {/* Dashboard */}
        <div className="px-2 mb-1">
          <Link
            to="/"
            className={`group flex items-center gap-3 px-4 py-2.5 text-sm rounded-r-lg transition-all duration-200 cursor-pointer relative
              ${location.pathname === '/'
                ? 'text-white bg-white/[0.06]'
                : 'text-gray-400 hover:text-white hover:bg-white/[0.03]'
              }`}
            style={location.pathname === '/' ? {
              borderLeft: '2px solid #22C55E',
              boxShadow: 'inset 4px 0 12px rgba(34, 197, 94, 0.2), 0 0 20px rgba(34, 197, 94, 0.1)',
            } : {
              borderLeft: '2px solid transparent',
            }}
          >
            <LayoutDashboard
              className={`w-4 h-4 shrink-0 transition-all duration-200
                ${location.pathname === '/'
                  ? 'text-[#22C55E]'
                  : 'text-gray-500 group-hover:text-gray-300 group-hover:translate-x-0.5'
                }`}
              style={location.pathname === '/' ? { filter: 'drop-shadow(0 0 6px rgba(34,197,94,0.6))' } : undefined}
            />
            <span className="group-hover:translate-x-0.5 transition-transform duration-200">
              Dashboard
            </span>
          </Link>
        </div>

        {/* Sectors */}
        {SECTORS.map((sector) => (
          <div key={sector.title} className="mt-4">
            <button
              onClick={() => toggleSector(sector.title)}
              className="w-full px-5 py-2 flex items-center justify-between cursor-pointer group"
            >
              <span
                className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-500 group-hover:text-gray-400 transition-colors"
                style={{
                  backgroundImage: 'linear-gradient(90deg, rgba(34, 197, 94, 0.3), rgba(6, 182, 212, 0.3))',
                  backgroundSize: '100% 1px',
                  backgroundPosition: 'bottom',
                  backgroundRepeat: 'no-repeat',
                  paddingBottom: '2px',
                }}
              >
                {sector.title}
              </span>
              {expandedSectors.has(sector.title)
                ? <ChevronDown className="w-3 h-3 text-gray-600" />
                : <ChevronRight className="w-3 h-3 text-gray-600" />
              }
            </button>
            {expandedSectors.has(sector.title) && (
              <div className="mt-1 px-2 space-y-0.5">
                {sector.items.map(renderNavItem)}
              </div>
            )}
          </div>
        ))}

        {/* Bottom navigation */}
        <div className="mt-6 pt-4 mx-4 border-t border-white/[0.06]">
          <div className="space-y-0.5">
            {BOTTOM_NAV.map(renderNavItem)}
          </div>
        </div>
      </nav>
    </aside>
  );
}
