import { useCallback, useEffect, useMemo, useState } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import { WebGpuFiberCanvas } from '@/components/webgpu/webgpu-fiber-canvas';
import GameScene from './scene/GameScene';
import { useGameStore } from './store/gameStore';
import { useGameInput } from './useGameInput';
import { useLowQuality } from './scene/quality';
import { usePresentationStore } from './scene/presentationStore';
import GameOverlays, { GameError } from './ui/GameOverlays';
const CAMERA = { fov: 64, near: 0.1, far: 280 };
export default function SlingSkidGame() {
  const phase = useGameStore(s => s.phase);
  const input = useGameInput();
  const low = useLowQuality();
  const [error, setError] = useState<Error | null>(null);
  const attempt = usePresentationStore(s => s.assetAttempt);
  const scene = useMemo(() => <GameScene key={attempt} />, [attempt]);
  const onError = useCallback((error: Error) => { setError(error); usePresentationStore.getState().setReady(false); }, []);
  useEffect(() => () => usePresentationStore.getState().setReady(false), []);
  return <View style={styles.screen}>
    {!error && <WebGpuFiberCanvas antialias={false} camera={CAMERA} dpr={Math.min(PixelRatio.get(), low ? 1 : 1.5)}
      onError={onError} powerPreference="high-performance" style={styles.canvas}>{scene}</WebGpuFiberCanvas>}
    {phase === 'playing' && !error && <View style={styles.tapLayer} onStartShouldSetResponder={() => true}
      onResponderGrant={event => input.begin(`touch:${event.nativeEvent.identifier}`)}
      onResponderEnd={event => event.nativeEvent.changedTouches.forEach(touch => input.end(`touch:${touch.identifier}`))}
      onResponderRelease={event => input.end(`touch:${event.nativeEvent.identifier}`)}
      onResponderTerminationRequest={() => true} onResponderTerminate={input.cancel} />}
    <GameOverlays />
    {error && <GameError message="WebGPU could not start on this device. Close and reopen the development build to try again." />}
  </View>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: '#7d995a' }, canvas: { flex: 1 }, tapLayer: { ...StyleSheet.absoluteFill, zIndex: 1 } });
