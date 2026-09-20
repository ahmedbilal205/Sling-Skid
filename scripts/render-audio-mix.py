"""Render the actual 48-second controller trace with downloaded recordings.

Example (the project venv contains numpy and imageio_ffmpeg):
  work/audio-tools/venv/bin/python scripts/render-audio-mix.py \
    --bpm 110 124 --music work/candidate-a.wav --music work/candidate-b.wav \
    --music-loop-end 34.909090909 --music-tail .18 --match-lufs -23 \
    --output work/audio-mix-review

Each alternate must already be normalized to a 110 BPM complete musical phrase.
The optional tail comes AFTER loop-end; it never shortens the phrase. Fixed-tempo
renders compare sound selection and mix balance, not the live adaptive tempo
transport. Use the in-game lab for tempo transitions and platform behavior.

Raw WAVs are float32, with no limiter or normalization. Matched PCM16 previews use
one static gain per render and a common achievable LUFS target, capped at -1 dBTP.
"""
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RATE = 44100


def parser():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--output', type=Path, default=ROOT / 'work/audio-mix-review')
    p.add_argument('--music', type=Path, action='append', help='Alternate normalized 110 BPM phrase; repeat to compare candidates')
    p.add_argument('--bpm', type=float, nargs='+', default=[110, 124])
    p.add_argument('--music-loop-start', type=float, default=0)
    p.add_argument('--music-loop-end', type=float, help='Alternate source phrase boundary in seconds, before tail')
    p.add_argument('--music-tail', type=float, default=0, help='Crossfade tail AFTER alternate phrase boundary')
    p.add_argument('--sfx-volume', type=float, default=.8)
    p.add_argument('--music-volume', type=float, default=.35)
    p.add_argument('--match-lufs', type=float, help='Also create statically loudness-matched PCM16 previews')
    p.add_argument('--fail-on-clip', action='store_true', help='Exit nonzero if any unnormalized render exceeds 0 dBTP')
    return p


def ffmpeg_path():
    value = os.environ.get('FFMPEG') or shutil.which('ffmpeg')
    if value:
        return value
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def run(command, **kwargs):
    result = subprocess.run(command, capture_output=True, **kwargs)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors='replace')[-2500:])
    return result


def decode(ffmpeg, source, tempo=1):
    command = [ffmpeg, '-v', 'error', '-i', str(source)]
    if abs(tempo - 1) > .000001:
        command += ['-af', f'atempo={tempo:.12f}']
    data = run(command + ['-ar', str(RATE), '-ac', '2', '-f', 'f32le', '-']).stdout
    result = np.frombuffer(data, dtype='<f4').reshape(-1, 2)
    if len(result) < 2 or not np.isfinite(result).all():
        raise ValueError(f'Invalid decoded recording: {source}')
    return result


def envelope(previous, target, seconds, length):
    if seconds <= 0:
        return np.full(length, target), target
    t = np.arange(length) / RATE
    values = target + (previous - target) * np.exp(-t / seconds)
    final = target + (previous - target) * math.exp(-(length / RATE) / seconds)
    return values, final


def samples(clip, positions, looping=False):
    if looping:
        positions = positions % len(clip)
        low = positions.astype(np.int64)
        high = (low + 1) % len(clip)
        weight = (positions - low)[:, None]
        return clip[low] * (1 - weight) + clip[high] * weight
    valid = (positions >= 0) & (positions < len(clip) - 1)
    bounded = np.clip(positions, 0, len(clip) - 1)
    low = bounded.astype(np.int64)
    high = np.minimum(low + 1, len(clip) - 1)
    weight = (bounded - low)[:, None]
    return (clip[low] * (1 - weight) + clip[high] * weight) * valid[:, None]


def render_effects(trace, clips):
    """Integrate source phase, controller gains and approximate Web Audio ramps."""
    size = round(trace['duration'] * RATE)
    out = np.zeros((size, 2), dtype=np.float64)
    music_gain = np.zeros(size, dtype=np.float64)
    music_running = np.zeros(size, dtype=np.bool_)
    first = trace['frames'][0]
    bus_levels = {bus: 1.0 for bus in first['buses']}
    loop_state = {key: {'position': 0., 'rate': 1., 'gain': 0., 'running': False} for key in first['loops']}
    master = trace['backendTrim'] * first['master']
    music_level = 0.
    voices = [{**voice, 'startSample': round(voice['start'] * RATE),
               'endSample': min(size, round(voice['stop'] * RATE) if voice['stop'] is not None else size)} for voice in trace['voices']]
    frames = trace['frames']
    for index, frame in enumerate(frames[:-1]):
        begin = round(frame['time'] * RATE)
        end = min(size, round(frames[index + 1]['time'] * RATE))
        length = end - begin
        if length <= 0:
            continue
        time = np.arange(length) / RATE
        duration = length / RATE
        bus_signals = {}
        for bus, command in frame['buses'].items():
            bus_signals[bus], bus_levels[bus] = envelope(bus_levels[bus], command['gain'], command['rampSeconds'] / 3, length)
        master_signal, master = envelope(master, trace['backendTrim'] * frame['master'], .03 / 3, length)
        for key, command in frame['loops'].items():
            current = loop_state[key]
            if not command['running']:
                current['running'] = False
                current['gain'] = 0
                continue
            just_started = not current['running']
            if just_started:
                current['rate'] = command['rate']
            rate_before = current['rate']
            target_rate = command['rate']
            # Integrating pitch rate avoids discontinuities from multiplying absolute time by rate.
            positions = current['position'] + RATE * (target_rate * time + (rate_before - target_rate) * .08 * (1 - np.exp(-time / .08)))
            current['position'] = (current['position'] + RATE * (target_rate * duration + (rate_before - target_rate) * .08 * (1 - math.exp(-duration / .08)))) % len(clips[key])
            current['rate'] = target_rate + (rate_before - target_rate) * math.exp(-duration / .08)
            # Browser loops spawn silent and receive their first gain on the next update.
            gain_target = 0 if just_started else command['gain']
            gain, current['gain'] = envelope(current['gain'], gain_target, .035 / 3, length)
            current['running'] = True
            out[begin:end] += samples(clips[key], positions, True) * (gain * bus_signals[command['bus']] * master_signal)[:, None]
        for voice in voices:
            if voice['startSample'] >= end or voice['endSample'] <= begin:
                continue
            positions = (np.arange(begin, end) - voice['startSample']) * voice['rate']
            present = (np.arange(begin, end) >= voice['startSample']) & (np.arange(begin, end) < voice['endSample'])
            gain = voice['gain'] * bus_signals[voice['bus']] * master_signal * present
            out[begin:end] += samples(clips[voice['id']], positions) * gain[:, None]
        if frame['music']['running']:
            gain, music_level = envelope(music_level, frame['music']['gain'], .025 / 3, length)
            music_gain[begin:end] = gain * bus_signals['music'] * master_signal
            music_running[begin:end] = True
        else:
            music_level = 0
    return out, music_gain, music_running


def render_music(clip, metadata, bpm, gain, running):
    factor = bpm / metadata['baseBpm']
    start = metadata['loopStart'] / factor * RATE
    end = metadata['loopEnd'] / factor * RATE
    period = end - start
    tail = metadata['tail'] / factor * RATE
    if period <= 0 or start < 0 or end > len(clip) + .025 * RATE:
        raise ValueError('Musical phrase boundaries exceed the stretched recording')
    # FFmpeg atempo can trim a few final samples. Report the available tail exactly.
    available_tail = max(0., min(tail, len(clip) - end - 1))
    cursor = np.cumsum(running, dtype=np.int64) - running.astype(np.int64)
    phase = cursor % period
    signal = samples(clip, start + phase)
    crossfade = (cursor >= period) & (phase < available_tail)
    if available_tail > 0 and np.any(crossfade):
        weight = (phase[crossfade] / available_tail)[:, None]
        signal[crossfade] = signal[crossfade] * weight + samples(clip, end + phase[crossfade]) * (1 - weight)
    return signal * gain[:, None], available_tail / RATE


def metrics(ffmpeg, signal):
    result = run([ffmpeg, '-v', 'info', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-',
                  '-af', 'loudnorm=I=-23:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], input=signal.astype('<f4').tobytes())
    log = result.stderr.decode(errors='replace')
    measurement = json.JSONDecoder().raw_decode(log[log.rfind('{'):])[0]
    peak = float(np.max(np.abs(signal)))
    rms = float(np.sqrt(np.mean(signal * signal)))
    return {'integratedLUFS': float(measurement['input_i']), 'truePeakDbTP': float(measurement['input_tp']),
            'loudnessRangeLU': float(measurement['input_lra']), 'samplePeakDbFS': 20 * math.log10(max(peak, 1e-12)),
            'rmsDbFS': 20 * math.log10(max(rms, 1e-12)), 'samplesBeyondFullScale': int(np.count_nonzero(np.abs(signal) > 1))}


def write_wav(ffmpeg, destination, signal, floating=True):
    run([ffmpeg, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-',
         '-c:a', 'pcm_f32le' if floating else 'pcm_s16le', str(destination)], input=signal.astype('<f4').tobytes())


def name_for(path):
    return re.sub(r'[^a-zA-Z0-9_-]+', '-', path.stem).strip('-') or 'music'


def main():
    args = parser().parse_args()
    if any(not math.isfinite(value) or value < 0 or value > 1 for value in [args.sfx_volume, args.music_volume]):
        raise ValueError('Effects and music volumes must be 0–1')
    if any(not math.isfinite(bpm) or bpm < 110 or bpm > 124 for bpm in args.bpm):
        raise ValueError('Comparison BPM must be between 110 and 124')
    if args.music_tail < 0 or args.music_loop_start < 0:
        raise ValueError('Loop start and tail must be non-negative')
    args.output.mkdir(parents=True, exist_ok=True)
    ffmpeg = ffmpeg_path()
    trace_path = args.output / 'controller-trace.json'
    run(['node', str(ROOT / 'scripts/trace-audio-mix.cjs'), '--output', str(trace_path),
         '--sfx-volume', str(args.sfx_volume), '--music-volume', str(args.music_volume)], cwd=ROOT)
    trace = json.loads(trace_path.read_text())
    required = set(trace['frames'][0]['loops']) | {voice['id'] for voice in trace['voices']}
    clips = {key: decode(ffmpeg, Path(trace['assets'][key]['source'])) for key in required}
    effects, music_gain, running = render_effects(trace, clips)
    sources = args.music or [Path(trace['assets']['music']['source'])]
    report = {'method': 'Actual 120 Hz controller/storyboard trace; integrated loop pitch; bus/cue cancellation; approximate browser gain ramps. No limiter.',
              'purpose': 'Fixed-tempo full-mix asset/balance audition. Use the live lab to verify adaptive tempo, platform playback, latency and loop transitions.',
              'settings': trace['settings'], 'duration': trace['duration'], 'sampleRate': RATE, 'trace': str(trace_path), 'renders': {}}
    measurements = []
    for source_index, source in enumerate(sources):
        source = source.resolve()
        if args.music:
            original = decode(ffmpeg, source)
            metadata = {'baseBpm': 110, 'loopStart': args.music_loop_start,
                        'loopEnd': args.music_loop_end if args.music_loop_end is not None else len(original) / RATE - args.music_tail,
                        'tail': args.music_tail}
        else:
            metadata = trace['musicMetadata']
            if metadata is None:
                raise ValueError('AUDIO_MUSIC metadata is required for the shipped soundtrack')
        if metadata['loopEnd'] <= metadata['loopStart']:
            raise ValueError('Loop end must be after loop start')
        for bpm in args.bpm:
            label = f'{source_index + 1:02d}-{name_for(source)}-{bpm:g}bpm'
            print(f'Rendering {label}', flush=True)
            clip = decode(ffmpeg, source, bpm / metadata['baseBpm'])
            music, available_tail = render_music(clip, metadata, bpm, music_gain, running)
            mixed = effects + music
            measured = metrics(ffmpeg, mixed)
            destination = args.output / f'{label}-raw.wav'
            write_wav(ffmpeg, destination, mixed)
            report['renders'][label] = {'musicSource': str(source), 'fixedBpm': bpm, 'sourceMetadata': metadata,
                                         'renderedCrossfadeTailSeconds': available_tail, 'rawWav': str(destination), 'raw': measured}
            measurements.append((label, destination, measured))
            print(json.dumps({'render': label, **measured}), flush=True)
    if args.match_lufs is not None:
        if not math.isfinite(args.match_lufs):
            raise ValueError('Matched loudness must be finite')
        # One common target for all candidates, chosen AFTER unaltered mix measurements.
        target = min(args.match_lufs, *[m['integratedLUFS'] - 1 - max(m['truePeakDbTP'], m['samplePeakDbFS']) for _, _, m in measurements])
        report['matchedTargetLUFS'] = target
        for label, raw_path, measured in measurements:
            gain_db = target - measured['integratedLUFS']
            signal = decode(ffmpeg, raw_path).astype(np.float64) * 10 ** (gain_db / 20)
            if np.max(np.abs(signal)) >= 1:
                raise ValueError('Static matching would clip; inspect source metrics')
            destination = args.output / f'{label}-matched.wav'
            write_wav(ffmpeg, destination, signal, floating=False)
            report['renders'][label]['matched'] = {'wav': str(destination), 'staticGainDb': gain_db, **metrics(ffmpeg, signal)}
    clipped = [label for label, _, measured in measurements if measured['truePeakDbTP'] > 0 or measured['samplesBeyondFullScale'] > 0]
    report['rawClippingDetected'] = clipped
    (args.output / 'mix-report.json').write_text(json.dumps(report, indent=2) + '\n')
    print(f'Report: {args.output / "mix-report.json"}', flush=True)
    if args.fail_on_clip and clipped:
        print(f'Unnormalized mix exceeds full scale: {", ".join(clipped)}', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, KeyError) as error:
        print(f'Audio mix render failed: {error}', file=sys.stderr)
        sys.exit(1)
