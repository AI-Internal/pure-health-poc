import React from 'react';
import {
  LayoutDashboard,
  PhoneCall,
  Radio,
  FileText,
  History,
  BarChart3,
  Settings,
  Shield,
} from 'lucide-react';
import { NavigationItem } from '../types';

interface SidebarProps {
  activeTab: NavigationItem;
  onTabChange: (tab: NavigationItem) => void;
  isCallActive: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  isCallActive,
}) => {
  const primaryNavItems: { id: NavigationItem; label: string; icon: React.ElementType; badge?: string }[] = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'live-call', label: 'Live Call Copilot', icon: PhoneCall, badge: isCallActive ? 'LIVE' : undefined },
    { id: 'twilio-center', label: 'Twilio Phone Demo', icon: Radio, badge: 'WEBHOOK' },
    { id: 'knowledge-base', label: 'Knowledge Base', icon: FileText },
    { id: 'call-history', label: 'Call Records', icon: History },
    { id: 'analytics', label: 'Care Analytics', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="w-56 bg-white border-r border-slate-200/80 text-slate-700 flex flex-col shrink-0 min-h-[calc(100vh-64px)]">
      <div className="px-4 py-4 uppercase text-[10px] font-bold text-slate-400 tracking-[0.2em]">
        Care Workspace
      </div>

      <nav className="flex-1 px-3 space-y-1">
        {primaryNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl font-medium text-xs transition-all ${
                isActive
                  ? 'bg-slate-900 text-white font-semibold shadow-xs'
                  : 'hover:bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </div>

              {item.badge && (
                <span className="bg-slate-800 text-white font-bold text-[9px] px-2 py-0.5 rounded-full">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* PureHealth Footer */}
      <div className="p-4 border-t border-slate-200/70 m-3 rounded-2xl bg-slate-50 text-[11px] text-slate-500 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-slate-400 font-medium text-[10px] uppercase tracking-wider">Status</span>
          <span className="flex items-center gap-1.5 text-slate-800 font-semibold text-[11px]">
            <span className="w-2 h-2 rounded-full bg-slate-800 animate-pulse" />
            Online
          </span>
        </div>
        <div className="text-[10px] text-slate-400 flex items-center gap-1 pt-1 border-t border-slate-200/60">
          <Shield className="w-3 h-3 text-slate-700" />
          <span>PureHealth Secured</span>
        </div>
      </div>
    </aside>
  );
};

