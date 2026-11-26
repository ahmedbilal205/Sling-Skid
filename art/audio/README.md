# Sling Skid: expressive driving audio

The shipped bank is **31 clips / 4,860,720 bytes**. All sound material comes from freely licensed downloads. Code processes and mixes the recordings; it does not compose synthesized replacement music.

The current soundtrack is **Breath by Holizna** from [Funk Collection](https://opengameart.org/content/funk-collection), CC0. The sustained tires use a longer [Tom Haigh/qubodup recording](https://opengameart.org/content/car-tire-squeal-skid-loop), CC BY 3.0. Source archives were downloaded through browser free-download flows. Full archives and rejected candidates remain in ignored `work/audio-downloads/`; selected originals and SHA-256 hashes are preserved under `sources/` and `sources.json`. Metro imports only `assets/audio/`.

## Rebuild

Python 3.9–3.12, the pinned dependencies, and FFmpeg are sufficient. FFmpeg comes from `FFMPEG`, PATH, or imageio-ffmpeg's bundled binary. Processing has no network access.

```sh
python3 -m venv work/audio-tools/venv
source work/audio-tools/venv/bin/activate
python -m pip install -r scripts/audio-requirements.txt
npm run audio:build
npm test
```

`scripts/build-audio.py` checks each used original's SHA-256, then uses FFmpeg for decoding/EQ/resampling/pitch/time stretch and NumPy for envelopes, layering, level matching and crossfades. Finished clips replace files atomically, so Metro never reads half an asset. The build also writes `processed.json` and `audioAssets.ts`. Effects/mechanical loops are mono 44.1 kHz/16-bit WAV; music is stereo 160 kbps AAC. The old synthesis command is disabled. Rebuilding the September 19 bank produced byte-identical files.

## Edit recipe

| Outputs | Source IDs | Processing |
|---|---|---|
| engineLow / engineMid / engineHigh | idle / mid / high | Same NOX car family, stable four-second excerpts, 65 Hz–4.2 kHz EQ, seam crossfade and matched levels |
| tireScrub | skidLong | 3.37-second rubber body; pitch ×0.86, 220 Hz–3.4 kHz EQ and 2 dB presence at 1.6 kHz |
| tireSqueal | skidLong | 3.11-second upper strain; 900 Hz–3.6 kHz EQ, reduced 2.4 kHz harshness, lower level |
| tireBite / tireGrip | skid | Separate 180/200 ms excerpts of Mike Koenig/qubodup's recording; shaped attacks and fast recovery tails |
| road / ambience | road / birds | Restrained road texture; birds play only in menu/results |
| tension | spring0–2 | Three spaced, softened creaks in a 3.8-second cycle; no electric-window motor |
| attach0–2 / release0–2 | metal0–2 / spring0–2 | Dry impact plus cable snap; three trimmed, faded variations |
| crash0–2 | carBody0–2 / carTrunk / collision | Recorded car-panel thump, low trunk body and qubodup collision crunch; EQ, pitch variants, compression, 800 ms decay; no baked-in tire skid |
| charged | metal0 / spring1 | 130 ms low latch and settling spring |
| releaseReady | metal1 | Two higher metal ticks 83 ms apart while the tether is held |
| perfect | spring1 / metal1 | Quiet mechanical flourish; no Good/Weak notification clips |
| burst / burstPerfect | wind / high / pluck | 600 ms air rush, engine surge and compact earned musical accent |
| linkedLaunch | wind / high / metal2 / pluck | 600 ms air and engine bed with a short metal strike followed by a recorded pluck |
| tripleLink | wind / high / metal2 / metal0 / pluck | 820 ms air and engine bed with two spaced metal strikes and a plucked finish |
| start / click / countdown / go | ignition / click / pluck / pizzi | Short, level-matched action/UI cues |
| music | musicGroove | Holizna's Breath, measured about 106 BPM; start after eight bars plus 30 ms, retain 16 bars, pitch-preserving `atempo=110/106`, 50 Hz–11 kHz EQ, mild 2.5 kHz reduction |

Music contains **34.909090909 seconds of phrase at 110 BPM plus a 180 ms natural outgoing tail**. `AUDIO_MUSIC` stores `baseBpm`, `loopStart`, `loopEnd`, and `tail`. The next repeat starts at `loopEnd`; subtracting the tail from the phrase would shorten the rhythm. The tail crossfades into the beginning without changing bar count. Musical pitch is retained while tempo rises to 124 BPM.

The historical Joth music/window-motor/confirmation/heavy-impact originals remain available for comparison, but are not used in the current bank. Full source credits, adaptation notices and CC BY links are in `CREDITS.md` and reachable in the game's Sound & music settings.

`charged.wav` uses Kenney's metal impact and bart's spring recording, both CC0. Original licenses, credits and SHA-256 values are listed with `metal0` and `spring1` in `sources.json`. The processed WAV has SHA-256 `cef23453d340770905adf64e741c4541e56349593ed6389270f8f971691adab5`.

`linkedLaunch.wav` reuses the existing NOX SOUND and Kenney recordings. Their source files, licenses and original SHA-256 values are listed in `sources.json`. The processed WAV has SHA-256 `b4435f746aec2d29a670c866a2a72ca86385c974e3079f08467037b10edc9869`.

`tripleLink.wav` uses the same credited CC0 NOX SOUND and Kenney banks. The recipe above identifies the entries and original checksums in `sources.json`. The processed WAV has SHA-256 `ba3656707d5f0fd3b3bcaacaf572f5314f36f006d60b1bde883d99880906891b`.

## Sound policy

`AudioController.ts` never writes gameplay state or uses gameplay RNG. Tires transition through rolling, entry bite, scrub, and grip recovery. Hysteresis and a cooldown prevent repeated chirps. Separate cornering load and road-relative slide controls use existing `turnRate`, `speed` and `lateralVelocity`; this is expressive sound design, not a new physical tire model. Higher squeal requires at least 120 ms of sustained stress. Grip can settle over roughly 220 ms while still in the bend. Tire playback requires an engaged sling and the current road segment to be an arc. Releasing or entering a straight immediately stops both tire loops and any bite/grip cue, clears accumulated tire intensity, and emits no exit chirp. Residual road-relative sideways speed cannot start a skid on a straight. Turn-boundary updates bypass the 30 Hz continuous-mix throttle; only the music/engine duck recovers smoothly after exit.

Three engine recordings blend in adjacent pairs. Actual tension controls quiet cable creaks. Ordinary Good/Weak turns have no jingle. Ordinary Perfect gets a mechanical flourish. Only a confirmed safe-exit burst receives the musical/engine reward; regrabbing cancels it.

Linked Launch uses its own single-voice recording at the normal streak pitch. Its attack is a metal strike and its second accent is a recorded pluck. The same bus, ducking and cancellation rules apply to both launch sounds. A combined Overdrive keeps the higher-priority Overdrive cue.

Triple Link plays one recorded launch voice at the top streak pitch. Its two strikes and plucked finish replace the two ordinary Overdrive reward voices. The mix uses the Overdrive duck and cancels with the burst, pause, mute, or retry.

After listening feedback, engine gains remain .11/.105/.095 and road .025–.055. Scrub now uses a concave response up to .68, squeal up to .34, and bite/grip .46/.38. Entry/exit/re-entry thresholds are .065/.045/.075: measured ordinary opening bends produce only .08–.18 intensity, so the prior .20 entry threshold suppressed them entirely. Both raw and smoothed intensity must cross entry to avoid false retriggers. Crash uses entirely new recordings at gain .90. Music and master levels are unchanged; the player's Effects volume still controls all effects together.

Six logical groups route music, engine/road, tires, sling/feedback, crash, and UI independently. Sustained skid progressively reduces music by up to 9 dB and engine by 4 dB, with an extra 2 dB road reduction. Alignment briefly lowers music 7 dB and tires 4 dB; burst lowers music 5 dB and tires 6 dB. The strongest reduction wins instead of multiplying requests. Critical attenuation precedes cue playback. Fixed master gain **0.82** replaces global amplitude-sum volume riding.

A crash fades the existing tire/engine layers over 240/180 ms and plays its compact hit/rattle. Music receives a contextual 0–4 dB dip, 100 ms hold and 350 ms recovery. An existing skid reduction recovers smoothly; there is no forced silence or restart. Results ease to a quieter music level.

Tempo follows sustained `paceSpeed`, independently of temporary burst acceleration: the initial pace through the separate `AUDIO_REFERENCE_SPEED` of 32 m/s maps linearly to **110–124 BPM**, with two-second exponential smoothing and a maximum two BPM/second change. Music remains bounded at 124 BPM while gameplay pace can continue above the old ceiling. Crash holds tempo; menu/results/retry ease toward their target. Pause/background freezes transport and tempo. Music position survives retry.

## Playback and lifecycle

- Web effects use decoded Web Audio buffers. Music uses exactly two reusable `HTMLAudioElement` players with `preservesPitch=true`, connected to the Web Audio music group. Their source positions determine phrase transitions; both receive the same playback rate. Every `play()` promise is caught and stale requests are invalidated.
- Native uses reusable expo-audio players with `shouldCorrectPitch=true` for music only. Source-time transition seeks compensate asynchronous seek delay, remain silent while pending, and are invalidated on pause/mute/disposal.
- On Android, a completed ExoPlayer retains its playback intent. Always pause and mute before rewinding a finished cue; otherwise seeking to zero automatically repeats it. Stop/mute also runs while players are buffering. Music handover accepts an exhausted outgoing player even though Android's `isLoaded` getter becomes false at EOF. Already-downloaded local assets load directly without a second asynchronous replacement.
- iOS respects the hardware silent switch (`playsInSilentMode: false`). Android retains media-volume playback in ringtone silent/vibrate mode (`playsInSilentMode: true`). Both obey in-game mute, and neither uses microphone permission.
- Group gains use Web Audio gain nodes or native player-volume multiplication. Backend `master()` is literal; do not multiply by a second fixed ceiling.
- Six effect voices, eight possible mechanical/environment loops and two music players bound resources. Failed clips are isolated. Effects older than 160 ms are discarded rather than queued late; native one-shot seeks have an 80 ms request cutoff.
- First browser playback needs a real user gesture. Pause, mute, background, retry and disposal cancel pending effects. Haptics keep their independent setting.
- Local profile settings persist `sound`, independent `effectsEnabled`/`musicEnabled` switches, `sfxVolume` (0.8), and `musicVolume` (0.35). Disabling a group retains its volume; volumes remain clamped to 0–1.

## Progression feedback

The offline progression update reuses existing human-recorded assets: `tireGrip` for Close call, `perfect` for a personal best, `burstPerfect` for a chapter/practice completion, and `release1` for results. These are quiet playback policies over the existing licensed bank; no new composition or synthesized sample is generated. Mechanical variants now use rates 1/.95/1.05. Perfect/burst chain accents rise by at most four semitones, while charge/alignment cues stay pitch-stable. Music retains its pace-based tempo and receives only a small smoothed gain lift for a high chain; existing ducking wins over that lift. Shared feedback priority delays personal-best/chapter audio until its notice can be shown without obscuring a driving cue or turn reward. Six effect voices and retry/pause/mute cancellation still apply.

## Full-mix audition

Open **Sound & music → Developer sound lab** in a development build. The 48-second comparison uses the same controller/backend and includes straight driving, gentle/hard skids, charge/alignment, ordinary release, confirmed burst, increasing pace, crash/results and retry. Its isolated state never changes gameplay. Pause/resume, live settings, group attenuation, tire state and BPM are visible. Closing, muting, backgrounding or changing the host run cancels the comparison.

The seed-42/7 driving replays supply real hold/release input for up to 600 simulation seconds, without changing physics or rewards. Production bundles omit the lab, storyboard and input driver.

For reproducible listening renders, activate the Python environment and run:

```sh
python scripts/render-audio-mix.py --bpm 110 124 --match-lufs -23 --output work/audio-mix-review --fail-on-clip
python scripts/render-audio-mix.py --bpm 110 117 124 --sfx-volume 1 --music-volume 1 --output work/audio-mix-max --fail-on-clip
```

`trace-audio-mix.cjs` records the real controller's 120 Hz storyboard output. The renderer integrates loop phases/rates, voices, cancellation and group envelopes. It exports raw float WAVs, LUFS/sample/true-peak measurements and optional previews matched with static gain. There is no limiter. Music uses a **fixed requested tempo** in these offline renders; the live lab verifies adaptive tempo changes. Alternate downloaded candidates can be supplied with repeated `--music PATH --music-loop-end 34.909090909 --music-tail .18` arguments after preparing them at 110 BPM.

The older `render-audio-review.py` remains an effects-only comparison utility. Use the full-mix renderer for current design decisions.

## Verification limits

Automated tests cover tire transitions, duplicate prevention, overlapping ducks, crash carryover, tempo smoothing/rate limits, 30/60/120 FPS consistency, guarded playback, complete phrase loops, isolated previews, missing assets and teardown. Full-mix maximum-volume renders at 110/117/124 BPM have no clipping; latest 110/124 BPM worst measured true peak is −7.95 dBTP. These measurements establish headroom, not musical taste or inaudibility of loop seams.

Desktop playback/interaction and export results are recorded in `PROJECT_GUIDE.md`. Native listening and acoustic onset latency remain unverified when no physical device is attached. Simulation-to-frame dispatch timestamps are not speaker latency. Human recognition of charge, alignment and earned boost, headphone/phone-speaker balance, harshness, and long-session listening fatigue need real listening assessment.
