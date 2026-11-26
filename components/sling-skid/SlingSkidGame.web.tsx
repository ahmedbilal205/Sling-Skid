import { Canvas } from '@react-three/fiber';
import { Component, type ReactNode, useCallback, useEffect, useMemo } from 'react';
import { useIsClient } from '@/hooks/use-is-client';
import { StyleSheet, View } from 'react-native';
import * as THREE from 'three/webgpu';
import GameScene from './scene/GameScene';
import { getGameRuntimeState, pauseGameRuntime, resumeGameRuntime, selectResultAction, startResultActionRuntime, useGameStore } from './store/gameStore';
import { useGameInput } from './useGameInput';
import { useLowQuality } from './scene/quality';
import { usePresentationStore } from './scene/presentationStore';
import { playUiSound, setGameAudioForeground, unlockGameAudio } from './audio/gameAudio';
import GameOverlays, { GameError } from './ui/GameOverlays';
import WebDriveSurface from './WebDriveSurface';
class WebGpuErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  render() { return this.state.error ? <GameError message="This game needs a WebGPU-capable browser. Try opening it in Chrome or Edge." /> : this.props.children; }
}
const CAMERA = { fov: 64, near: 0.1, far: 280 };
function isKeyboardControl(target: EventTarget | null) {
  return target instanceof HTMLElement && !!target.closest('button, input, textarea, select, a, [role=button], [role=switch], [contenteditable=true]');
}
export default function SlingSkidGame() {
  const phase = useGameStore(s => s.phase);
  const { begin, end, cancel } = useGameInput();
  const low = useLowQuality();
  const client = useIsClient();
  const attempt = usePresentationStore(s => s.assetAttempt);
  const scene = useMemo(() => <GameScene key={attempt} />, [attempt]);
  const onCreated = useCallback(() => usePresentationStore.getState().setReady(false), []);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('[role=dialog]')) return;
      if ((event.code === 'Escape' || event.key === 'Escape') && !event.repeat) {
        event.preventDefault(); cancel();
        if (getGameRuntimeState().phase === 'paused') { unlockGameAudio(); resumeGameRuntime(); } else pauseGameRuntime();
        return;
      }
      if (event.defaultPrevented || isKeyboardControl(event.target) || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Space' || event.key === ' ') {
        const s = getGameRuntimeState();
        const result = selectResultAction(s);
        if (!result && s.phase !== 'playing') return;
        event.preventDefault();
        if (event.repeat) return;
        if (result) {
          cancel(); playUiSound(); startResultActionRuntime();
        } else begin('keyboard');
      }
    };
    const keyup = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (getGameRuntimeState().phase === 'playing' && !isKeyboardControl(event.target)) event.preventDefault();
      end('keyboard');
    };
    const blur = () => { setGameAudioForeground(false); cancel(); pauseGameRuntime(); };
    const focus = () => setGameAudioForeground(!document.hidden);
    const visibility = () => { if (document.hidden) blur(); else focus(); };
    window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', blur); window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', blur); window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', visibility); usePresentationStore.getState().setReady(false);
    };
  }, [begin, end, cancel]);
  return <View style={styles.screen}>
    {client && <WebGpuErrorBoundary><Canvas camera={CAMERA} shadows={{ type: THREE.PCFShadowMap }} dpr={low ? 1 : 1.5} onCreated={onCreated}
      gl={async props => {
        const renderer = new THREE.WebGPURenderer({ alpha: false, antialias: true, canvas: props.canvas as HTMLCanvasElement });
        await renderer.init(); renderer.shadowMap.enabled = true;
        renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
        return renderer;
      }} style={styles.canvas}>{scene}</Canvas></WebGpuErrorBoundary>}
    {phase === 'playing' && <WebDriveSurface begin={begin} end={end} />}
    <GameOverlays />
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#7d995a' },
  canvas: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});
