"""Original, deterministic arcade effects. No sampled or third-party recordings."""
from pathlib import Path
import math, random, struct, wave
RATE = 22050
DEST = Path(__file__).resolve().parents[1] / 'assets/audio'
DEST.mkdir(parents=True, exist_ok=True)
def write(name, seconds, synth, loop=False):
    random.seed(817)
    frames = bytearray()
    for i in range(round(seconds * RATE)):
        t = i / RATE
        envelope = 1 if loop else min(1, t / .008) * max(0, 1 - t / seconds) ** 1.8
        value = max(-1, min(1, synth(t) * envelope))
        frames.extend(struct.pack('<h', round(value * 26000)))
    with wave.open(str(DEST / (name + '.wav')), 'wb') as output:
        output.setnchannels(1); output.setsampwidth(2); output.setframerate(RATE); output.writeframes(frames)
def sine(f, t): return math.sin(2 * math.pi * f * t)
def noise(): return random.random() * 2 - 1
write('engine', 1, lambda t: .23*sine(70,t)+.13*sine(140,t)+.07*sine(210,t)+.035*sine(420,t), True)
write('tires', 1, lambda t: (.13*noise()+.08*sine(930+math.sin(t*math.pi*2)*40,t)) * (.75+.25*sine(7,t)), True)
write('attach', .15, lambda t: .3*sine(430-700*t,t)+.24*noise()*math.exp(-t*50))
write('release', .22, lambda t: .3*sine(600+2000*t,t)+.06*noise())
write('turn', .3, lambda t: .2*sine(660 if t<.12 else 880,t)+.07*sine(1320,t))
write('burst', .48, lambda t: .26*noise()*(.5+.5*math.sin(t*6))+.17*sine(170+900*t,t))
write('crash', .65, lambda t: .5*noise()*math.exp(-t*5)+.26*sine(100-75*t,t))
write('start', .25, lambda t: .22*sine(330+600*t,t)+.1*sine(660,t))
