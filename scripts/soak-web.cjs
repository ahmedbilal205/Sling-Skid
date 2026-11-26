// Runs against the development web build. Chrome, storage, and scores belong to a temporary profile.
const { spawn } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

function driveAndMeasure(minutes) {
  const find = suffix => {
    const module = [...globalThis.__r.getModules()].find(([, entry]) => entry.verboseName?.endsWith(suffix));
    if (!module) throw Error('Start the Expo development server before running the soak');
    return globalThis.__r(module[0]);
  };
  const game = find('store/gameStore.ts'), driver = find('audio/devAudioDriver.ts');
  const fiber = find('fiber.esm.js'), wrecks = find('crash/wreckScene.ts');
  find('audio/gameAudio.ts').unlockGameAudio();
  const seeds = [42, 7, 1, 15, 11];
  const result = { frames: 0, runs: 0, turns: 0, contacts: 0, linkedLaunches: 0, overdrives: 0,
    activeMs: 0, roads: {}, samples: [], done: false };
  let previous = performance.now(), sampleAt = 0, crashAt = 0, frames = [];
  function start() {
    result.runs++;
    game.useGameStore.getState().setSettings({ quality: result.runs % 2 ? 'high' : 'low', reducedMotion: result.runs % 4 === 0 });
    const seed = seeds[(result.runs - 1) % seeds.length];
    result.roads[seed] = (result.roads[seed] ?? 0) + 1;
    driver.startAudioReplay(seed);
    crashAt = 0;
  }
  start();
  function frame(now) {
    const delta = now - previous;
    previous = now;
    // A suspended machine or hidden tab cannot contribute minutes of unrendered play.
    result.activeMs += Math.min(250, delta);
    result.frames++;
    frames.push(delta);
    const s = game.getGameRuntimeState();
    if (s.phase === 'paused') game.resumeGameRuntime();
    if (s.phase === 'playing' && s.turnsCompleted >= 3 + result.runs % 6 && driver.getAudioReplayStatus().active)
      driver.stopAudioReplay();
    if (s.phase === 'gameOver') {
      if (!crashAt) crashAt = now;
      if (now-crashAt > 1450) {
        result.turns += s.turnsCompleted;
        result.contacts += wrecks.getWreck(s.runId)?.damage.size ?? 0;
        result.linkedLaunches += s.linkedLaunches;
        result.overdrives += s.overdrives;
        start();
      }
    }
    if (result.activeMs-sampleAt >= 30000) {
      frames.sort((a,b) => a-b);
      const renderer = [...fiber._roots.values()][0].store.getState().gl;
      result.samples.push({ seconds: Math.round(result.activeMs/1000), p50:frames[frames.length>>1],
        p95:frames[Math.floor(frames.length*.95)], p99:frames[Math.floor(frames.length*.99)],
        over50ms:frames.filter(delta => delta > 50).length, worst:frames.at(-1), ...renderer.info.memory });
      frames = []; sampleAt = result.activeMs;
    }
    if (result.activeMs < minutes*60000) requestAnimationFrame(frame);
    else result.done = true;
  }
  globalThis.slingSoak = result;
  requestAnimationFrame(frame);
}

async function run() {
  const address = new URL(process.argv[2] ?? 'http://localhost:8081');
  const minutes = Number(process.argv[3] ?? 20);
  if (!Number.isFinite(minutes) || minutes<=0) throw Error('Duration must be positive, in minutes');
  const chrome = process.env.CHROME_BIN ?? [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
    path.join(process.env.ProgramFiles ?? '', 'Google/Chrome/Application/chrome.exe'),
  ].find(existsSync);
  if (!chrome) throw Error('Set CHROME_BIN to your Chromium or Chrome executable');
  const profile = mkdtempSync(path.join(tmpdir(), 'sling-web-'));
  const proc = spawn(chrome, ['--headless=new','--mute-audio','--no-first-run','--no-default-browser-check','--enable-unsafe-webgpu',
    '--remote-debugging-port=0','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--user-data-dir='+profile,'about:blank'], { stdio:'ignore' });
  let socket;
  const stop = () => proc.kill();
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  try {
    const portFile = path.join(profile,'DevToolsActivePort');
    let targets = [];
    for (let i=0; i<300 && !targets.some(t=>t.type==='page'); i++) {
      await delay(100);
      if (!existsSync(portFile)) continue;
      const port = readFileSync(portFile,'utf8').split('\n')[0];
      if (!/^\d+$/.test(port)) continue;
      try { targets = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json(); }
      catch { /* Chrome writes the port file just before it starts listening. */ }
    }
    if (!targets.some(t=>t.type==='page')) throw Error('Chrome did not open a debugging target');
    socket = new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{socket.onopen = resolve; socket.onerror = reject;});
    let id = 0, exception;
    const pending = new Map();
    socket.onmessage = ({data}) => {
      const msg = JSON.parse(data);
      if (msg.method==='Runtime.exceptionThrown') exception = msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text;
      if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id); }
    };
    const send = (method,params={}) => new Promise((resolve,reject) => {
      if (socket.readyState!==WebSocket.OPEN) { reject(Error('Chrome disconnected'));return; }
      const ticket = ++id;
      pending.set(ticket, msg => msg.error ? reject(Error(msg.error.message)) : resolve(msg.result));
      socket.send(JSON.stringify({id:ticket,method,params}));
    });
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate',{expression,returnByValue:true,userGesture:true});
      if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable');
    await send('Emulation.setFocusEmulationEnabled',{enabled:true});
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:address.href});
    let ready = false;
    for (let i=0; i<240 && !ready; i++) {
      await delay(500);
      ready = await evaluate("document.body?.innerText.includes('Let’s roll')");
    }
    if (!ready) throw Error('The menu did not finish loading');
    await evaluate('('+driveAndMeasure.toString()+')('+minutes+')');
    let count = 0;
    for (;;) {
      await delay(1000);
      if (exception) throw Error(exception);
      const result = await evaluate('globalThis.slingSoak');
      if (result.samples.length>count) { console.log(JSON.stringify(result.samples.at(-1))); count=result.samples.length; }
      if (result.done) { console.log(JSON.stringify(result)); break; }
    }
  } finally {
    socket?.close(); stop(); process.removeListener('SIGINT',stop); process.removeListener('SIGTERM',stop);
    for (let i=0;proc.exitCode===null&&proc.signalCode===null&&i<50;i++) await delay(100);
    rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
