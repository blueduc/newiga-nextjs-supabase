import { Box, Sparkles } from 'lucide-react';

export function BrandLogo() {
  return (
    <div className="flex items-center gap-3">
      <div className="relative grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
        <Box className="h-7 w-7" />
        <Sparkles className="absolute -right-1 -top-1 h-4 w-4" />
      </div>
      <div>
        <div className="text-xl font-black tracking-tight text-slate-950">资料盒子</div>
        <div className="text-xs text-slate-400">AI FileBox</div>
      </div>
    </div>
  );
}
