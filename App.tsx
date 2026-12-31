import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Flag,
  Pause,
  Play,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SkyhookEngine } from './game/engine';
import { LEVELS } from './game/levels';
import type { HudSnapshot } from './game/types';

function formatTime(sec: number): string {
  return `${sec.toFixed(2)}s`;
}

const INITIAL_HUD: HudSnapshot = {
  phase: 'TITLE',
  levelIndex: 0,
  levelCount: LEVELS.length,
  levelName: LEVELS[0].name,
  levelSubtitle: LEVELS[0].subtitle,
  elapsedTime: 0,
  progress: 0,
  starsCollected: 0,
  totalStars: LEVELS[0].stars.length,
  speedKmh: 0,
  bestTime: null,
  isNewBest: false,
  medal: 'none',
  goldTime: LEVELS[0].goldTime,
  silverTime: LEVELS[0].silverTime,
  muted: false,
  saveData: {},
  checkpointReached: false,
  failReason: null,
  grappleActive: false,
  hasTarget: false,
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SkyhookEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0)
    );
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new SkyhookEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const medalLabel =
    hud.medal === 'gold'
      ? 'Gold Medal'
      : hud.medal === 'silver'
        ? 'Silver Medal'
        : hud.medal === 'bronze'
          ? 'Bronze Medal'
          : '';

  const medalColor =
    hud.medal === 'gold'
      ? 'text-amber-300'
      : hud.medal === 'silver'
        ? 'text-slate-200'
        : 'text-orange-300';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#2f5e88]">
      {/* Full-viewport interactive physics canvas */}
      <canvas
        ref={canvasRef}
        className={`block h-full w-full ${hud.phase === 'PLAYING' ? 'canvas-cursor-aim' : ''}`}
      />

      {/* Minimal active-play HUD */}
      {hud.phase === 'PLAYING' && (
        <>
          <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 px-5 pt-4 sm:px-7 sm:pt-5">
            {/* Left: Course name & clean progress line to flag */}
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex items-baseline gap-2.5 text-white drop-shadow-[0_1px_3px_rgba(15,23,42,0.55)]">
                <span className="font-mono text-xs font-semibold tabular-nums text-white/80">
                  0{hud.levelIndex + 1}
                </span>
                <span className="truncate font-display text-lg font-semibold tracking-tight whitespace-nowrap">
                  {hud.levelName}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative h-1.5 w-28 overflow-hidden rounded-full bg-slate-950/35 sm:w-44">
                  <div
                    className="h-full rounded-full bg-[#E04A32] transition-transform duration-100"
                    style={{
                      width: '100%',
                      transform: `scaleX(${Math.max(0.02, hud.progress)})`,
                      transformOrigin: 'left',
                    }}
                  />
                </div>
                <Flag className="h-3.5 w-3.5 shrink-0 text-white/90 drop-shadow" />
              </div>
            </div>

            {/* Center: Tabular timer & stars */}
            <div className="flex flex-col items-center gap-1 drop-shadow-[0_1px_3px_rgba(15,23,42,0.6)]">
              <div className="font-mono text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                {formatTime(hud.elapsedTime)}
              </div>
              <div className="flex items-center gap-1.5" aria-label={`Stars collected: ${hud.starsCollected} of ${hud.totalStars}`}>
                {Array.from({ length: hud.totalStars }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-4 w-4 transition-transform duration-200 ${
                      i < hud.starsCollected
                        ? 'scale-110 fill-[#F2B84B] text-[#6B430C]'
                        : 'fill-slate-950/30 text-white/70'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Right: Crisp single-line affordance controls */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                title={hud.muted ? 'Unmute (M)' : 'Mute (M)'}
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/35 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {hud.muted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartLevel(false)}
                aria-label="Restart course"
                title="Restart (R)"
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/35 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <RotateCcw className="h-4.5 w-4.5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                aria-label="Pause game"
                title="Pause (P / Esc)"
                className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/35 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Pause className="h-4.5 w-4.5" />
              </button>
            </div>
          </header>

          {/* Subtle bottom play cue for first moment before launch */}
          {hud.elapsedTime < 0.05 && (
            <div className="pointer-events-none fixed inset-x-0 bottom-6 z-20 flex justify-center px-4">
              <p className="text-center text-sm font-medium text-white drop-shadow-[0_1px_4px_rgba(15,23,42,0.75)]">
                Hold click or Space to grapple
                <span className="mx-2 text-white/60" aria-hidden="true">·</span>
                A / D to pump swing
                <span className="mx-2 text-white/60" aria-hidden="true">·</span>
                W / S to reel
              </p>
            </div>
          )}

          {/* Touch-only side pump buttons for mobile players */}
          {isTouchDevice && (
            <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex items-center justify-between px-5">
              <button
                type="button"
                aria-label="Swing back"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchMove('left', true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchMove('left', false);
                }}
                onPointerCancel={() => engineRef.current?.setTouchMove('left', false)}
                onPointerLeave={() => engineRef.current?.setTouchMove('left', false)}
                className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/40 text-white backdrop-blur-sm active:bg-slate-950/65"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="Swing forward"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchMove('right', true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchMove('right', false);
                }}
                onPointerCancel={() => engineRef.current?.setTouchMove('right', false)}
                onPointerLeave={() => engineRef.current?.setTouchMove('right', false)}
                className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-950/40 text-white backdrop-blur-sm active:bg-slate-950/65"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </div>
          )}
        </>
      )}

      {/* Brief subtle respawn flash message on hazard or fall */}
      {hud.phase === 'FAILED' && (
        <div className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center">
          <div className="font-display text-lg font-semibold text-white drop-shadow-[0_2px_6px_rgba(15,23,42,0.7)]">
            {hud.checkpointReached ? 'Back to checkpoint...' : 'Try again...'}
          </div>
        </div>
      )}

      {/* Full-bleed live animated title overlay */}
      {hud.phase === 'TITLE' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-t from-slate-950/65 via-slate-950/12 to-slate-950/20 p-6 sm:p-10">
          {/* Top quiet utility row */}
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => engineRef.current?.toggleMute()}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg bg-slate-950/35 text-white backdrop-blur-sm transition-colors hover:bg-slate-950/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {hud.muted ? <VolumeX className="h-4.5 w-4.5" /> : <Volume2 className="h-4.5 w-4.5" />}
            </button>
          </div>

          {/* Bottom-aligned editorial title + course strip + single primary CTA */}
          <div className="pointer-events-auto mx-auto flex w-full max-w-5xl flex-col gap-6 pb-2 md:flex-row md:items-end md:justify-between">
            <div className="max-w-lg">
              <h1 className="font-display text-[clamp(3rem,6.5vw,5rem)] font-extrabold leading-[0.95] tracking-tight text-white drop-shadow-[0_3px_14px_rgba(15,23,42,0.45)]">
                Skyhook
              </h1>
              <p className="mt-2.5 text-base font-medium text-white/90 drop-shadow-[0_1px_4px_rgba(15,23,42,0.6)] sm:text-lg">
                Swing across alpine anchor points to reach the finish flag.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => engineRef.current?.startGame(hud.levelIndex)}
                  className="inline-flex h-12 items-center gap-2.5 rounded-lg bg-[#E04A32] px-7 font-display text-base font-semibold text-white shadow-lg shadow-slate-950/30 transition-all duration-150 hover:bg-[#c93e28] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
                >
                  <Play className="h-4.5 w-4.5 fill-current" />
                  Play Course 0{hud.levelIndex + 1}
                </button>
                <div className="text-sm text-white/85 drop-shadow-[0_1px_3px_rgba(15,23,42,0.6)]">
                  <span>{hud.levelName}</span>
                  {hud.bestTime !== null && (
                    <>
                      <span className="mx-2 text-white/50" aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Best {formatTime(hud.bestTime)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Compact interactive course selector */}
            <div className="flex flex-col gap-2 md:items-end">
              <div className="grid grid-cols-6 gap-1.5 sm:flex sm:items-center sm:gap-2">
                {LEVELS.map((lvl, idx) => {
                  const rec = hud.saveData[lvl.id];
                  const selected = idx === hud.levelIndex;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => engineRef.current?.selectLevel(idx, false)}
                      title={`${lvl.name}${rec?.bestTime ? ` — Best ${formatTime(rec.bestTime)}` : ''}`}
                      className={`flex h-12 w-full min-w-[46px] flex-col items-center justify-center rounded-lg px-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-14 ${
                        selected
                          ? 'bg-white text-slate-900 shadow-md'
                          : rec?.completed
                            ? 'bg-slate-900/55 text-white backdrop-blur-sm hover:bg-slate-900/75'
                            : 'bg-slate-950/35 text-white/80 backdrop-blur-sm hover:bg-slate-950/55'
                      }`}
                    >
                      <span className="font-mono text-sm font-bold leading-none tabular-nums">
                        0{lvl.id}
                      </span>
                      <div className="mt-1 flex items-center gap-0.5">
                        {[0, 1, 2].map((sIdx) => (
                          <span
                            key={sIdx}
                            className={`h-1.5 w-1.5 rounded-full ${
                              rec && sIdx < rec.bestStars
                                ? 'bg-[#F2B84B]'
                                : selected
                                  ? 'bg-slate-300'
                                  : 'bg-white/30'
                            }`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-white/75 drop-shadow-[0_1px_2px_rgba(15,23,42,0.7)]">
                Hold Click or Space to grapple
                <span className="mx-1.5 text-white/45" aria-hidden="true">·</span>
                A / D to swing
                <span className="mx-1.5 text-white/45" aria-hidden="true">·</span>
                W / S to reel
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pause modal */}
      {hud.phase === 'PAUSED' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl bg-slate-900/95 p-7 text-white shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-tight">Paused</h2>
            <p className="mt-1 text-sm text-slate-300">
              <span>0{hud.levelIndex + 1}</span>
              <span className="mx-2 text-slate-500" aria-hidden="true">·</span>
              <span>{hud.levelName}</span>
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#E04A32] px-5 font-display text-sm font-semibold text-white transition-colors hover:bg-[#c93e28] whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.restartLevel(false)}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-700 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Course
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-transparent px-5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800/70 hover:text-white whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                Course Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Course complete summary modal */}
      {hud.phase === 'LEVEL_COMPLETE' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl bg-slate-900/95 p-7 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-slate-400">
                  <span>Course 0{hud.levelIndex + 1} Complete</span>
                  {hud.isNewBest && (
                    <>
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      <span className="font-semibold text-amber-300">New Best</span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 font-display text-2xl font-bold tracking-tight">
                  {hud.levelName}
                </h2>
              </div>
              <div className={`text-sm font-semibold ${medalColor}`}>{medalLabel}</div>
            </div>

            <div className="mt-6 flex items-end justify-between border-y border-slate-800 py-5">
              <div>
                <div className="text-xs text-slate-400">Finish Time</div>
                <div className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums text-white">
                  {formatTime(hud.elapsedTime)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 pb-1">
                {Array.from({ length: hud.totalStars }).map((_, i) => (
                  <Star
                    key={i}
                    className={`h-7 w-7 ${
                      i < hud.starsCollected
                        ? 'fill-[#F2B84B] text-[#F2B84B]'
                        : 'fill-slate-800 text-slate-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>
                Gold {formatTime(hud.goldTime)}
                <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
                Silver {formatTime(hud.silverTime)}
              </span>
              {hud.bestTime !== null && <span>Best {formatTime(hud.bestTime)}</span>}
            </div>

            <div className="mt-6 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.restartLevel(false)}
                className="flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-700 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                Replay
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.nextLevel()}
                className="flex h-11 flex-[1.4] items-center justify-center gap-2 rounded-lg bg-[#E04A32] px-5 font-display text-sm font-semibold text-white transition-colors hover:bg-[#c93e28] whitespace-nowrap"
              >
                {hud.levelIndex + 1 < hud.levelCount ? 'Next Course' : 'Play Again'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => engineRef.current?.returnToTitle()}
              className="mt-3 w-full py-2 text-center text-xs font-medium text-slate-400 transition-colors hover:text-white"
            >
              Return to Course Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
