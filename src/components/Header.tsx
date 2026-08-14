import React from 'react';
import {
  PhoneCall,
  Radio,
  ShieldCheck,
  User,
} from 'lucide-react';

interface HeaderProps {
  activeCopilotName: string;
  isCallActive: boolean;
  onOpenLiveCall: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isCallActive,
  onOpenLiveCall,
}) => {
  return (
    <header className="bg-white border-b border-slate-200/80 text-slate-900 px-6 py-3.5 flex items-center justify-between sticky top-0 z-40 shadow-xs shrink-0 h-16">
      {/* PureHealth Brand Logo */}
      <div className="flex items-center gap-3">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span className="font-serif tracking-[0.2em] text-xl font-bold text-slate-900 uppercase">
              PURE<span className="font-sans font-light text-slate-800">HEALTH</span>
            </span>
            <span className="text-slate-900 font-bold text-lg leading-none">✦</span>
          </div>
          <span className="text-[9px] uppercase tracking-[0.25em] font-medium text-slate-400 font-sans -mt-0.5">
            Voice Intelligence & Care
          </span>
        </div>
      </div>

      {/* Center Actions */}
      <div className="flex items-center gap-3">
        {isCallActive ? (
          <div className="flex items-center gap-3 bg-slate-100 border border-slate-300 px-4 py-1.5 rounded-full">
            <div className="w-2.5 h-2.5 rounded-full bg-slate-900 animate-ping" />
            <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">Live Call in Progress</span>
            <button
              onClick={onOpenLiveCall}
              className="ml-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium px-3.5 py-1 rounded-full transition-colors flex items-center gap-1.5 shadow-xs"
            >
              <PhoneCall className="w-3.5 h-3.5 text-white" />
              Open Copilot
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="hidden md:flex items-center gap-2 px-3 py-1 bg-slate-100 rounded-full border border-slate-200">
              <span className="w-2 h-2 rounded-full bg-slate-800 animate-pulse"></span>
              <span className="text-[11px] font-medium text-slate-700">PureHealth AI Engine Active</span>
            </div>
          </div>
        )}
      </div>

      {/* Right User & Security Info */}
      <div className="flex items-center gap-4">
        <div className="hidden lg:flex items-center gap-2 text-xs text-slate-500 border-r border-slate-200 pr-4">
          <ShieldCheck className="w-4 h-4 text-slate-700" />
          <span>HIPAA Compliant</span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 font-medium text-xs">
            <User className="w-4 h-4 text-slate-600" />
          </div>
          <div className="text-left hidden sm:block">
            <div className="text-xs font-semibold text-slate-800">Elena Rodriguez</div>
            <div className="text-[10px] text-slate-400">PureHealth Executive</div>
          </div>
        </div>
      </div>
    </header>
  );
};

