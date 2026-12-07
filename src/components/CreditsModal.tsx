import React from 'react';
import { X, Shield, ExternalLink } from 'lucide-react';

interface CreditsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CreditsModal: React.FC<CreditsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credits-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/95 border border-white/10 p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 id="credits-modal-title" className="text-lg font-display font-bold tracking-wide text-white">
              3D Assets & Attribution Credits
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close Credits"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-5 space-y-4 text-sm leading-relaxed text-slate-300">
          <div className="space-y-3">
            <div className="pb-3 border-b border-white/5">
              <p className="font-semibold text-white">&ldquo;9mm Pistol&rdquo; by Quaternius</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Licensed under Creative Commons Attribution (CC-BY 4.0) · Source: Poly Pizza
              </p>
            </div>

            <div className="pb-3 border-b border-white/5">
              <p className="font-semibold text-white">&ldquo;SMG Compact West&rdquo; by Pichuliru</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Licensed under Creative Commons Attribution (CC-BY 4.0) · Source: Poly Pizza
              </p>
            </div>

            <div className="pb-3 border-b border-white/5">
              <p className="font-semibold text-white">&ldquo;Concrete Barrier&rdquo; by J-Toastie</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Licensed under Creative Commons Attribution (CC-BY 4.0) · Source: Poly Pizza
              </p>
            </div>

            <div>
              <p className="font-semibold text-white">Environment Props, Character Rigs &amp; PBR Textures</p>
              <p className="text-xs text-slate-400 mt-0.5">
                Created by Quaternius, Kenney, Cinevva, and ambientCG · Public Domain (CC0)
              </p>
            </div>
          </div>

          <div className="pt-2 text-xs text-slate-400 flex items-center justify-between">
            <span>Engine: Babylon.js WebGL PBR Pipeline</span>
            <a
              href="https://poly.pizza"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 transition-colors"
            >
              <span>Poly Pizza</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="pt-3 border-t border-white/10 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
