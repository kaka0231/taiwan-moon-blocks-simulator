import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { JiaobeiScene } from '../scene/JiaobeiScene';
import type {
  CameraPreset,
  ThrowOutcome,
  ThrowPhase,
  WoodFinish,
} from '../types/jiaobei';

export interface JiaobeiViewportHandle {
  beginLift: () => void;
  throwBlocks: (outcome: ThrowOutcome) => void;
  prepareBlocks: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
}

interface JiaobeiViewportProps {
  woodFinish: WoodFinish;
  cameraPreset: CameraPreset;
  onPhaseChange: (phase: ThrowPhase) => void;
  onSettled: (outcome: ThrowOutcome) => void;
}

export const JiaobeiViewport = forwardRef<JiaobeiViewportHandle, JiaobeiViewportProps>(
  function JiaobeiViewport({ woodFinish, cameraPreset, onPhaseChange, onSettled }, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const sceneRef = useRef<JiaobeiScene | null>(null);
    const [webglUnavailable, setWebglUnavailable] = useState(false);

    // Keep latest callbacks in refs so React updates never tear down WebGL
    const onPhaseChangeRef = useRef(onPhaseChange);
    const onSettledRef = useRef(onSettled);
    onPhaseChangeRef.current = onPhaseChange;
    onSettledRef.current = onSettled;

    useImperativeHandle(
      ref,
      () => ({
        beginLift: () => {
          if (sceneRef.current) {
            sceneRef.current.beginLift();
          } else {
            onPhaseChangeRef.current('lifting');
          }
        },
        throwBlocks: (outcome: ThrowOutcome) => {
          if (sceneRef.current) {
            sceneRef.current.throwBlocks(outcome);
          } else {
            onPhaseChangeRef.current('tossing');
            window.setTimeout(() => {
              onPhaseChangeRef.current('settled');
              onSettledRef.current(outcome);
            }, 600);
          }
        },
        prepareBlocks: () => {
          if (sceneRef.current) {
            sceneRef.current.prepareBlocks();
          } else {
            onPhaseChangeRef.current('idle_held');
          }
        },
        setCameraPreset: (preset: CameraPreset) => {
          sceneRef.current?.setCameraPreset(preset);
        },
      }),
      [],
    );

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      let instance: JiaobeiScene | null = null;
      try {
        instance = new JiaobeiScene(container, {
          onPhaseChange: (p) => onPhaseChangeRef.current(p),
          onSettled: (outcome) => onSettledRef.current(outcome),
          onContextLost: () => setWebglUnavailable(true),
          onContextRestored: () => setWebglUnavailable(false),
        });
        sceneRef.current = instance;
      } catch {
        setWebglUnavailable(true);
      }

      return () => {
        instance?.dispose();
        sceneRef.current = null;
      };
    }, []);

    useEffect(() => {
      sceneRef.current?.setWoodFinish(woodFinish);
    }, [woodFinish]);

    useEffect(() => {
      sceneRef.current?.setCameraPreset(cameraPreset);
    }, [cameraPreset]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#160F0D]">
        {/* Isolated empty mount node strictly dedicated to the Three.js WebGL canvas */}
        <div
          ref={mountRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label="3D 臺灣宮廟擲筊場景，可拖曳旋轉視角"
        />

        {webglUnavailable && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#18110E] p-8 text-center">
            <div className="max-w-md space-y-3 border border-[#D4A456]/25 bg-[#211613] p-6 rounded-xl">
              <h2 className="font-display text-xl font-bold text-[#F5EFE6]">
                無法啟動 3D 渲染環境
              </h2>
              <p className="text-sm leading-relaxed text-[#C9BEB2]">
                您的瀏覽器目前未啟用 WebGL 或繪圖上下文暫時中斷。您仍可點擊下方按鈕進行誠心擲筊並查看完整筊象解說。
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
