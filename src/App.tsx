import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Shield,
  Heart,
  RotateCcw,
  Repeat,
  UserCheck,
  Zap,
  Volume2,
  VolumeX,
  Info,
  FastForward,
  Play,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { CreditsModal } from './components/CreditsModal';
import { MidnightExtractionEngine } from './game/MidnightExtractionEngine';
import { HudState, INITIAL_HUD_STATE, WEAPONS } from './types/game';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MidnightExtractionEngine | null>(null);

  const [hud, setHud] = useState<HudState>(INITIAL_HUD_STATE);
  const [isMuted, setIsMuted] = useState(false);
  const [isCreditsOpen, setIsCreditsOpen] = useState(false);
  const [webglLost, setWebglLost] = useState(false);

  // Virtual joystick UI state
  const [joystickUi, setJoystickUi] = useState<{
    active: boolean;
    originX: number;
    originY: number;
    currentX: number;
    currentY: number;
  }>({
    active: false,
    originX: 0,
    originY: 0,
    currentX: 0,
    currentY: 0,
  });

  const joystickPointerId = useRef<number | null>(null);
  const aimPointerId = useRef<number | null>(null);
  const lastAimPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
    };

    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);

    const game = new MidnightExtractionEngine(canvas, (nextState) => {
      setHud(nextState);
    });
    engineRef.current = game;

    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      game.dispose();
      engineRef.current = null;
    };
  }, []);

  const toggleAudioMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    soundEngine.setMuted(next);
  };

  // Left Touch Zone: Virtual Joystick for Movement
  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joystickPointerId.current = e.pointerId;

    const rect = e.currentTarget.getBoundingClientRect();
    const ox = e.clientX - rect.left;
    const oy = e.clientY - rect.top;

    setJoystickUi({
      active: true,
      originX: ox,
      originY: oy,
      currentX: ox,
      currentY: oy,
    });
    engineRef.current?.setMoveInput(0, 0);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const maxRadius = 48;
    const dx = cx - joystickUi.originX;
    const dy = cy - joystickUi.originY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);

    const knobX = joystickUi.originX + Math.cos(angle) * clampedDist;
    const knobY = joystickUi.originY + Math.sin(angle) * clampedDist;

    setJoystickUi((prev) => ({
      ...prev,
      currentX: knobX,
      currentY: knobY,
    }));

    const normX = (Math.cos(angle) * clampedDist) / maxRadius;
    const normY = -(Math.sin(angle) * clampedDist) / maxRadius;
    engineRef.current?.setMoveInput(normX, normY);
  };

  const handleJoystickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joystickPointerId.current !== e.pointerId) return;
    joystickPointerId.current = null;
    setJoystickUi((prev) => ({ ...prev, active: false }));
    engineRef.current?.setMoveInput(0, 0);
  };

  // Right Touch Zone: Drag-to-Aim
  const handleAimDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerId.current = e.pointerId;
    lastAimPos.current = { x: e.clientX, y: e.clientY };
  };

  const handleAimMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastAimPos.current.x;
    const dy = e.clientY - lastAimPos.current.y;
    lastAimPos.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addAimDelta(dx, -dy);
  };

  const handleAimUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (aimPointerId.current !== e.pointerId) return;
    aimPointerId.current = null;
  };

  const currentWeapon = WEAPONS[hud.activeWeapon];
  const currentAmmo = hud.ammo[hud.activeWeapon];
  const extractionPercent = Math.min(100, Math.round((hud.distanceMeters / hud.totalDistance) * 100));

  return (
    <div className="relative w-screen h-dvh overflow-hidden bg-slate-950 select-none touch-none">
      {/* Full-Viewport 3D Babylon.js Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full outline-none"
        aria-label="Save The Girl: Midnight Extraction 3D Viewport"
      />

      {/* WebGL Context Lost Fallback */}
      {webglLost && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center">
          <AlertTriangle className="w-10 h-10 text-amber-400 mb-3" />
          <h2 className="text-xl font-display font-bold text-white">3D Graphics Context Interrupted</h2>
          <p className="text-sm text-slate-400 mt-1 max-w-md">
            Your mobile browser paused the WebGL rendering pipeline. Tap reload or restore the window to continue.
          </p>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ACTIVE GAMEPLAY TACTICAL MOBILE HUD                                   */}
      {/* ===================================================================== */}
      {hud.phase === 'playing' && (
        <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
          {/* Top Tactical Bar: VIP Integrity, Extraction Progress, Kevlar Armor, Audio & Credits */}
          <div className="flex items-start justify-between gap-2 sm:gap-4 pointer-events-auto">
            {/* Left: VIP Integrity & Bodyguard Kevlar Bars */}
            <div className="flex flex-col gap-2 bg-black/55 backdrop-blur-md border border-white/10 rounded-2xl p-3 min-w-[165px] sm:min-w-[220px]">
              {/* VIP Health Bar */}
              <div>
                <div className="flex items-center justify-between text-xs font-medium mb-1">
                  <span className="flex items-center gap-1.5 text-rose-300">
                    <Heart className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>VIP Integrity</span>
                  </span>
                  <span className="font-mono text-white">{hud.vipHealth}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-rose-500 transition-transform duration-150 origin-left"
                    style={{ transform: `scaleX(${hud.vipHealth / 100})` }}
                  />
                </div>
              </div>

              {/* Bodyguard Kevlar Bar */}
              <div>
                <div className="flex items-center justify-between text-xs font-medium mb-1">
                  <span className="flex items-center gap-1.5 text-cyan-300">
                    <Shield className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                    <span>Kevlar Vest</span>
                  </span>
                  <span className="font-mono text-white">{hud.playerKevlar}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-cyan-400 transition-transform duration-150 origin-left"
                    style={{ transform: `scaleX(${hud.playerKevlar / 100})` }}
                  />
                </div>
              </div>
            </div>

            {/* Center: 260m Distance-to-Extraction Meter */}
            <div className="flex-1 max-w-xs bg-black/55 backdrop-blur-md border border-white/10 rounded-2xl px-3.5 py-2.5 text-center">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                <span className="truncate font-medium text-amber-300">Zone {hud.currentZone}</span>
                <span className="font-mono text-white">
                  {hud.distanceMeters}m / {hud.totalDistance}m
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${extractionPercent / 100})` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-slate-400 truncate">
                {hud.zoneName} · Threats: <span className="font-mono text-white">{hud.activeEnemiesCount}</span>
              </div>
            </div>

            {/* Right: Audio Mute & Credits Trigger */}
            <div className="flex items-center gap-1.5 bg-black/55 backdrop-blur-md border border-white/10 rounded-2xl p-1.5">
              <button
                type="button"
                onClick={toggleAudioMute}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              >
                {isMuted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsCreditsOpen(true)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Open 3D Asset Credits"
              >
                <Info className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center Crosshair Reticle + Metallic Reload Progress Ring + Sniper Laser Alerts */}
          <div className="relative flex flex-col items-center justify-center my-auto">
            {/* Status Banner / Sniper Warning / Body-Block Alert */}
            <div className="absolute -top-24 flex flex-col items-center gap-1.5 text-center px-4">
              {hud.isBodyBlockingLaser ? (
                <div className="px-3.5 py-1.5 rounded-lg bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 text-xs font-semibold tracking-wide backdrop-blur-sm">
                  SHIELDING VIP — KEVLAR INTERCEPTING SNIPER LASER
                </div>
              ) : hud.sniperWarning ? (
                <div className="px-3.5 py-1.5 rounded-lg bg-rose-500/25 border border-rose-400/50 text-rose-200 text-xs font-semibold tracking-wide backdrop-blur-sm">
                  SNIPER LASER ON VIP — STEP INTO BEAM OR ELIMINATE SHOOTER
                </div>
              ) : null}

              {hud.statusBanner && (
                <div className="text-xs sm:text-sm font-display font-semibold tracking-wide text-amber-300 drop-shadow">
                  {hud.statusBanner}
                </div>
              )}
            </div>

            {/* Tactical Crosshair & Metallic Reload Progress Ring */}
            <div className="relative w-16 h-16 flex items-center justify-center">
              <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
                <circle
                  cx="32"
                  cy="32"
                  r="24"
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="2.5"
                />
                {hud.isReloading && (
                  <circle
                    cx="32"
                    cy="32"
                    r="24"
                    fill="none"
                    stroke="#f59e0b"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 24}
                    strokeDashoffset={2 * Math.PI * 24 * (1 - hud.reloadProgress)}
                  />
                )}
              </svg>
              <Crosshair
                className={`absolute w-7 h-7 transition-transform duration-100 ${
                  hud.hitMarker === 'head'
                    ? 'text-amber-400 scale-125'
                    : hud.hitMarker === 'body'
                    ? 'text-rose-400 scale-110'
                    : 'text-white/80'
                }`}
              />
            </div>
            {hud.isReloading && (
              <span className="mt-1 text-[11px] font-mono font-semibold text-amber-300 tracking-wider">
                RELOADING {Math.round(hud.reloadProgress * 100)}%
              </span>
            )}
          </div>

          {/* Interactive Touch Regions (Left Virtual Joystick + Right Drag-to-Aim) */}
          <div className="fixed inset-x-0 top-24 bottom-28 z-10 grid grid-cols-2 pointer-events-auto">
            {/* Left Half: Virtual Joystick Touch Surface */}
            <div
              onPointerDown={handleJoystickDown}
              onPointerMove={handleJoystickMove}
              onPointerUp={handleJoystickUp}
              onPointerCancel={handleJoystickUp}
              className="relative w-full h-full touch-none"
            >
              {/* Persistent visual thumb joystick indicator in bottom-left */}
              <div
                className="absolute w-28 h-28 rounded-full border border-white/20 bg-black/35 backdrop-blur-sm flex items-center justify-center transition-opacity"
                style={{
                  left: joystickUi.active ? joystickUi.originX - 56 : 28,
                  top: joystickUi.active ? joystickUi.originY - 56 : undefined,
                  bottom: joystickUi.active ? undefined : 12,
                }}
              >
                <div
                  className="w-11 h-11 rounded-full bg-amber-400/85 shadow-lg border border-white/40"
                  style={{
                    transform: joystickUi.active
                      ? `translate(${joystickUi.currentX - joystickUi.originX}px, ${
                          joystickUi.currentY - joystickUi.originY
                        }px)`
                      : 'translate(0px, 0px)',
                  }}
                />
              </div>
            </div>

            {/* Right Half: Drag-to-Aim Touch Surface */}
            <div
              onPointerDown={handleAimDown}
              onPointerMove={handleAimMove}
              onPointerUp={handleAimUp}
              onPointerCancel={handleAimUp}
              className="relative w-full h-full touch-none flex items-end justify-end p-4"
            >
              <span className="text-[11px] text-white/40 pointer-events-none hidden sm:inline">
                Drag right side to aim
              </span>
            </div>
          </div>

          {/* Bottom Tactical Action Controls Bar (Thumb Zone) */}
          <div className="relative z-20 flex items-end justify-between gap-2 pointer-events-auto">
            {/* Left Tactical Cluster: VIP FOLLOW/HOLD + COVER + FOCUS (Slow-Mo) */}
            <div className="flex flex-wrap items-center gap-2">
              {/* COVER Button (highlights when near cover or active in cover) */}
              <button
                type="button"
                onClick={() => engineRef.current?.toggleCover()}
                className={`min-h-[48px] px-4 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm tracking-wide border transition-all whitespace-nowrap shrink-0 flex items-center gap-2 ${
                  hud.inCover
                    ? 'bg-cyan-500 text-slate-950 border-cyan-300 shadow-lg shadow-cyan-500/25'
                    : hud.canTakeCover
                    ? 'bg-amber-500/90 text-slate-950 border-amber-300 shadow-lg shadow-amber-500/25'
                    : 'bg-black/60 text-slate-300 border-white/15 hover:bg-white/10'
                }`}
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>{hud.inCover ? 'IN COVER (PEEK)' : hud.canTakeCover ? 'TAKE COVER' : 'COVER'}</span>
              </button>

              {/* VIP FOLLOW / HOLD COVER Toggle */}
              <button
                type="button"
                onClick={() => engineRef.current?.toggleVipCommand()}
                className={`min-h-[48px] px-3.5 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm tracking-wide border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  hud.vipCommand === 'HOLD'
                    ? 'bg-rose-500/90 text-white border-rose-300'
                    : 'bg-black/60 text-emerald-300 border-emerald-400/30 hover:bg-white/10'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>VIP: {hud.vipCommand === 'FOLLOW' ? 'FOLLOW' : 'HOLD COVER'}</span>
              </button>

              {/* FOCUS (Slow-Mo) Button */}
              <button
                type="button"
                onClick={() => engineRef.current?.toggleFocusSlowMo()}
                className={`min-h-[48px] px-3.5 py-2.5 rounded-xl font-display font-bold text-xs sm:text-sm tracking-wide border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  hud.isFocusActive
                    ? 'bg-amber-400 text-slate-950 border-amber-200'
                    : 'bg-black/60 text-amber-300 border-amber-400/30 hover:bg-white/10'
                }`}
              >
                <Zap className="w-4 h-4 shrink-0" />
                <span>FOCUS {Math.round(hud.focusEnergy)}%</span>
              </button>
            </div>

            {/* Right Weapon & Fire Cluster: SWITCH WEAPON (SMG / 9MM) + RELOAD + Large FIRE Button */}
            <div className="flex items-end gap-2">
              <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2">
                {/* SWITCH WEAPON (SMG / 9MM) */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.switchWeapon()}
                  className="min-h-[48px] px-3.5 py-2 rounded-xl bg-black/65 border border-white/15 hover:bg-white/10 text-left transition-colors whitespace-nowrap shrink-0 flex items-center gap-2.5"
                >
                  <Repeat className="w-4 h-4 text-amber-400 shrink-0" />
                  <div>
                    <div className="text-[10px] text-slate-400 leading-none">WEAPON (SMG / 9MM)</div>
                    <div className="text-xs sm:text-sm font-display font-bold text-white mt-0.5">
                      {currentWeapon.shortName} ·{' '}
                      <span className="font-mono text-amber-300">
                        {currentAmmo}/{currentWeapon.magSize}
                      </span>
                    </div>
                  </div>
                </button>

                {/* RELOAD Button */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerReload()}
                  disabled={hud.isReloading || currentAmmo >= currentWeapon.magSize}
                  className="min-h-[48px] min-w-[48px] px-3.5 py-2.5 rounded-xl bg-black/65 border border-white/15 hover:bg-white/10 disabled:opacity-40 text-slate-200 font-display font-bold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className={`w-4 h-4 ${hud.isReloading ? 'animate-spin text-amber-400' : ''}`} />
                  <span>RELOAD</span>
                </button>
              </div>

              {/* Large FIRE / AIM Button (Holding in cover pops Player up to return fire) */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setFiring(true);
                }}
                onPointerUp={() => engineRef.current?.setFiring(false)}
                onPointerCancel={() => engineRef.current?.setFiring(false)}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-rose-600 active:bg-rose-500 border-2 border-rose-300/80 shadow-xl shadow-rose-600/30 flex flex-col items-center justify-center text-white font-display font-bold tracking-wider active:scale-95 transition-transform shrink-0"
              >
                <Crosshair className="w-7 h-7 mb-0.5" />
                <span className="text-sm sm:text-base">FIRE</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. SCRIPTED 5-SECOND OPENING STANDOFF CUTSCENE OVERLAY                */}
      {/* ===================================================================== */}
      {hud.phase === 'cutscene' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between">
          {/* Top Letterbox Bar with Skip Cutscene Button */}
          <div className="h-16 bg-gradient-to-b from-black/90 to-transparent px-6 flex items-center justify-between pointer-events-auto">
            <div className="text-xs font-mono text-amber-400 tracking-wider">
              OPENING STANDOFF · LIVE IN-ENGINE CINEMATIC
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.skipCutscene()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-display font-bold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>SKIP CUTSCENE</span>
              <FastForward className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom Letterbox Bar with Live Cutscene Caption */}
          <div className="h-24 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-6 flex items-center justify-center">
            <p className="text-sm sm:text-base font-medium text-slate-100 text-center max-w-xl">
              {hud.cutsceneSubtitle}
            </p>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TITLE SCREEN / BRIEFING OVERLAY                                       */}
      {/* ===================================================================== */}
      {hud.phase === 'title' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/80 backdrop-blur-[2px]">
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-8">
            <span className="font-display font-bold text-lg tracking-wider text-white whitespace-nowrap shrink-0">
              MIDNIGHT EXTRACTION
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={toggleAudioMute}
                className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
                <span>{isMuted ? 'Muted' : 'Audio On'}</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCreditsOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Info className="w-4 h-4 text-amber-400" />
                <span>Credits</span>
              </button>
            </div>
          </header>

          {/* Center Hero Briefing */}
          <div className="my-auto max-w-2xl">
            <div className="text-xs font-medium text-amber-400 tracking-wide mb-2">
              Tactical 3D VIP Close-Protection Escort · 260m Alley Gauntlet
            </div>
            <h1
              className="font-display font-bold text-white tracking-tight leading-none mb-4"
              style={{ fontSize: 'clamp(2.25rem, 5vw, 3.75rem)', textWrap: 'balance' }}
            >
              Save The Girl: Midnight Extraction
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl mb-6">
              Escort the high-value VIP 260 meters down a rain-slicked midnight alley to the armored extraction SUV.
              Snap behind concrete barriers and dumpsters for cover, command the VIP to hold position during ambushes,
              and physically step into red sniper laser beams to body-block lethal shots with your Kevlar vest.
            </p>

            {/* Tactical Feature Briefing Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-7 text-xs text-slate-300">
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10">
                <div className="font-display font-bold text-white text-sm mb-1">Cover &amp; Peek Fire</div>
                <p className="text-slate-400">
                  Tap COVER near barriers or cars to crouch behind protection. Hold FIRE to pop up and return fire.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10">
                <div className="font-display font-bold text-white text-sm mb-1">Laser Body-Blocking</div>
                <p className="text-slate-400">
                  Snipers project a red laser onto the VIP. Step into the beam to absorb the round with your Kevlar.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-900/80 border border-white/10">
                <div className="font-display font-bold text-white text-sm mb-1">SMG &amp; 9mm Arsenal</div>
                <p className="text-slate-400">
                  Switch between the 30-round Compact SMG for flankers and the high-precision 9mm Pistol for headshots.
                </p>
              </div>
            </div>

            {/* Primary DEPLOY CTA */}
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                disabled={hud.isLoading}
                onClick={() => engineRef.current?.startDeployment()}
                className="min-h-[52px] px-8 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-display font-bold text-base tracking-wider shadow-xl shadow-amber-500/20 flex items-center gap-2.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {hud.isLoading ? `LOADING 3D ASSETS (${hud.loadProgress}%)` : 'DEPLOY'}
                </span>
              </button>

              <span className="text-xs text-slate-400">
                Touch Controls · Or WASD + Space (Cover) + Q (Switch) + R (Reload) + E (VIP)
              </span>
            </div>
          </div>

          {/* Footer Metadata */}
          <footer className="flex items-center justify-between text-xs text-slate-400 pt-4 border-t border-white/10">
            <span>Babylon.js WebGL PBR · 60 FPS Mobile Guardrails</span>
            <span>3 Escalating Sectors · 260m Extraction</span>
          </footer>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VICTORY / GAME OVER MISSION DEBRIEF MODAL                             */}
      {/* ===================================================================== */}
      {(hud.phase === 'victory' || hud.phase === 'gameover') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-white/15 p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center gap-3 mb-3">
              {hud.phase === 'victory' ? (
                <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-8 h-8 text-rose-400 shrink-0" />
              )}
              <div>
                <div className="text-xs font-mono text-slate-400">
                  {hud.phase === 'victory' ? 'EXTRACTION COMPLETE' : 'EXTRACTION FAILED'}
                </div>
                <h2 className="text-2xl font-display font-bold text-white">
                  {hud.phase === 'victory' ? 'VIP Reached Extraction SUV' : 'Mission Compromised'}
                </h2>
              </div>
            </div>

            <p className="text-sm text-slate-300 mb-5">
              {hud.phase === 'victory'
                ? 'You escorted the VIP through all 260 meters of the midnight ambush and secured the extraction vehicle.'
                : hud.gameOverReason}
            </p>

            <div className="grid grid-cols-2 gap-3 mb-6 text-xs">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-slate-400">Distance Escorted</div>
                <div className="text-lg font-mono font-bold text-white mt-0.5">
                  {hud.distanceMeters}m / 260m
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-slate-400">Hostiles Neutralized</div>
                <div className="text-lg font-mono font-bold text-amber-400 mt-0.5">
                  {hud.kills} ({hud.headshots} Headshots)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-slate-400">Laser Shots Body-Blocked</div>
                <div className="text-lg font-mono font-bold text-cyan-400 mt-0.5">
                  {hud.bodyBlocks}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-white/10">
                <div className="text-slate-400">VIP Integrity Remaining</div>
                <div className="text-lg font-mono font-bold text-rose-400 mt-0.5">
                  {hud.vipHealth}%
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCreditsOpen(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Credits
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startDeployment()}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wide transition-colors whitespace-nowrap shrink-0"
              >
                DEPLOY AGAIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attribution Credits Modal */}
      <CreditsModal isOpen={isCreditsOpen} onClose={() => setIsCreditsOpen(false)} />
    </div>
  );
}

export default App;
